import axios from "axios"
import { graph } from "../graph/graph.js"
import { addMessage } from "../config/memory.js"
import { classifyLLMError } from "../utils/errorHandler.js"
import { indexDocumentForRag, getIndexedDocumentSummary } from "../utils/ragManager.js"

const MAX_FILE_CONTEXT_CHARS = 12000
const HARD_MAX_PROMPT_CHARS = 28000

const safePersistMessage = async (conversationId, role, content) => {
    if (!conversationId || !content) return
    try {
        await axios.post(`${process.env.CHAT_SERVICE}/save-message`, {
            conversationId,
            role,
            content
        })
    } catch (err) {
        console.warn(`[Agent] Failed to persist ${role} message to chat-service:`, err.message)
    }
}

const extractPdfDetails = async (buffer) => {
    try {
        const { PDFParse } = await import("pdf-parse")
        const parser = new PDFParse({ data: new Uint8Array(buffer) })
        await parser.load()
        const textResult = await parser.getText()
        return {
            text: textResult?.text || "",
            pages: Array.isArray(textResult?.pages) ? textResult.pages : [],
            totalPages: textResult?.total || textResult?.pages?.length || 1,
        }
    } catch (err) {
        console.warn("[PDFParse] Could not parse PDF:", err.message)
        return { text: "", pages: [], totalPages: 0 }
    }
}

const sendSSEErrorAndEnd = (res, classifiedError) => {
    res.write(`data: ${JSON.stringify({ error: classifiedError })}\n\n`)
    res.write("data: [DONE]\n\n")
    res.end()
}

export const agent = async (req, res) => {
    try {
        const { prompt, conversationId, agent: requestedAgent, file } = req.body

        if (!prompt && !file) {
            return res.status(400).json({ message: "Prompt or file is required" })
        }

        let userPrompt = (prompt || "").trim()
        let fileContext = ""
        let fileTruncated = false
        let ragEmptyPdf = false
        let indexedFileInfo = null
        let userDisplayMessage = userPrompt
        let imageDataUrl = null

        if (file) {
            const fileName = file.name || "attached_file"
            if (file.type === "application/pdf" && file.base64) {
                const buffer = Buffer.from(file.base64, "base64")
                const { text: pdfText, pages, totalPages } = await extractPdfDetails(buffer)
                if (pdfText && pdfText.trim().length >= 30) {
                    // Index the entire multi-page PDF into RAG storage (Redis + MongoDB)
                    indexedFileInfo = await indexDocumentForRag({
                        conversationId,
                        fileName,
                        fileType: "application/pdf",
                        pages,
                        fullText: pdfText,
                    })
                    console.log(`[RAG] Indexed PDF "${fileName}": ${indexedFileInfo.totalChunks} chunks across ${totalPages} pages`)
                } else {
                    ragEmptyPdf = true
                    fileContext = `\n\n[Attached Document: "${fileName}" — NOTE: No selectable text could be extracted from this PDF. It appears to be a scanned image PDF. Inform the user clearly and suggest uploading screenshots of the pages for Vision analysis.]`
                }
                userDisplayMessage = `📎 **Attached Document:** \`${fileName}\`${userPrompt ? `\n\n${userPrompt}` : ''}`
            } else if (file.dataUrl && file.dataUrl.startsWith("data:image")) {
                imageDataUrl = file.dataUrl
                fileContext = `\n\n[Attached Image: "${fileName}"]`
                userDisplayMessage = `![${fileName}](${file.dataUrl})${userPrompt ? `\n\n${userPrompt}` : ''}`
            } else if (file.text) {
                if (file.text.length > MAX_FILE_CONTEXT_CHARS) {
                    // Large text/code/doc files also get indexed into RAG for full retrieval!
                    indexedFileInfo = await indexDocumentForRag({
                        conversationId,
                        fileName,
                        fileType: file.type || "text/plain",
                        fullText: file.text,
                    })
                } else {
                    fileContext = `\n\n[Attached File: "${fileName}"]\n\`\`\`\n${file.text}\n\`\`\``
                    // Also index smaller text files so follow-up turns remember them via RAG
                    indexedFileInfo = await indexDocumentForRag({
                        conversationId,
                        fileName,
                        fileType: file.type || "text/plain",
                        fullText: file.text,
                    })
                }
                userDisplayMessage = `📎 **Attached File:** \`${fileName}\`${userPrompt ? `\n\n${userPrompt}` : ''}`
            }
        }

        const existingDocs = await getIndexedDocumentSummary(conversationId)
        const hasRagDocs = existingDocs.length > 0
        const ragFileNames = existingDocs.map((d) => d.name)

        const fullPrompt = fileContext
            ? `${userPrompt || (imageDataUrl ? "Analyze and explain this image." : "Analyze and summarize the attached file.")}${fileContext}`
            : (userPrompt || (indexedFileInfo ? `Summarize and explain the uploaded document "${indexedFileInfo.fileName}".` : ""))

        const isStream = req.headers.accept?.includes("text/event-stream") || req.query.stream === "true" || req.body.stream !== false

        // Reject prompts that are strictly larger than free-tier hard input ceiling
        if (fullPrompt.length > HARD_MAX_PROMPT_CHARS) {
            const contextFullError = {
                code: "CONTEXT_WINDOW_FULL",
                status: 413,
                title: "Context Window Full",
                message: `Your message (${Math.ceil(fullPrompt.length / 4).toLocaleString()} est. tokens) exceeds the free-tier input limit.`,
                suggestion: "Shorten your prompt or upload a smaller file, or start a New Chat.",
                retryAfterSeconds: null,
            }
            if (isStream) {
                res.setHeader("Content-Type", "text/event-stream; charset=utf-8")
                res.setHeader("Cache-Control", "no-cache, no-transform")
                res.setHeader("Connection", "keep-alive")
                return sendSSEErrorAndEnd(res, contextFullError)
            }
            return res.status(413).json({ error: contextFullError, message: contextFullError.message })
        }

        // Route uploaded images to vision, uploaded PDFs to pdf, or let router inspect RAG docs
        let targetAgent = requestedAgent
        if (imageDataUrl) {
            targetAgent = "vision"
        } else if (file?.type === "application/pdf") {
            targetAgent = "pdf"
        } else if (!targetAgent || targetAgent === "chat" || targetAgent === "auto") {
            if (file?.text) {
                targetAgent = "coding"
            }
        }

        // Optimistically record the user prompt in chat service and memory
        await safePersistMessage(conversationId, "user", userDisplayMessage)
        await addMessage(conversationId, "user", userDisplayMessage)

        if (isStream) {
            res.setHeader("Content-Type", "text/event-stream; charset=utf-8")
            res.setHeader("Cache-Control", "no-cache, no-transform")
            res.setHeader("Connection", "keep-alive")
            res.setHeader("X-Accel-Buffering", "no")
            if (typeof res.flushHeaders === "function") res.flushHeaders()

            let accumulatedResponse = ""
            let sentMeta = false

            const emitMetaIfNeeded = (contextMeta) => {
                if (sentMeta) return
                const shouldEmit =
                    contextMeta?.contextTrimmed ||
                    contextMeta?.historySummarized ||
                    contextMeta?.ragUsed ||
                    fileTruncated ||
                    ragEmptyPdf ||
                    Boolean(indexedFileInfo)

                if (shouldEmit) {
                    sentMeta = true
                    res.write(`data: ${JSON.stringify({
                        meta: {
                            contextTrimmed: Boolean(contextMeta?.contextTrimmed),
                            historySummarized: Boolean(contextMeta?.historySummarized),
                            droppedCount: contextMeta?.droppedCount || 0,
                            fileTruncated,
                            estimatedTokens: contextMeta?.estimatedTokens || 0,
                            ragUsed: Boolean(contextMeta?.ragUsed),
                            ragFiles: contextMeta?.ragFiles || existingDocs || [],
                            ragRetrieved: contextMeta?.ragRetrieved || [],
                            ragEmptyPdf,
                        }
                    })}\n\n`)
                    if (typeof res.flush === "function") res.flush()
                }
            }

            if (fileTruncated || ragEmptyPdf) {
                emitMetaIfNeeded({ contextTrimmed: false })
            }

            const runStream = async (minimalContext = false) => {
                const eventStream = graph.streamEvents({
                    prompt: fullPrompt,
                    conversationId,
                    agent: targetAgent,
                    imageDataUrl,
                    hasRagDocs,
                    ragFileNames,
                    minimalContext
                }, { version: "v2" })

                for await (const event of eventStream) {
                    if (event.event === "on_chain_end" && event.data?.output?.contextMeta) {
                        emitMetaIfNeeded(event.data.output.contextMeta)
                    }
                    if (
                        event.event === "on_chat_model_stream" &&
                        event.metadata?.langgraph_node !== "router" &&
                        !event.tags?.includes("internal_summarizer")
                    ) {
                        const chunk = event.data?.chunk?.content
                        if (chunk && typeof chunk === "string") {
                            accumulatedResponse += chunk
                            res.write(`data: ${JSON.stringify({ chunk })}\n\n`)
                            if (typeof res.flush === "function") res.flush()
                        }
                    }
                }
            }

            try {
                try {
                    await runStream(false)
                } catch (firstErr) {
                    const classified = classifyLLMError(firstErr)
                    // If context window overflowed before emitting any tokens, retry once without history
                    if (classified.code === "CONTEXT_WINDOW_FULL" && !accumulatedResponse) {
                        console.warn("[Agent] Context window hit, retrying once with minimal context...")
                        res.write(`data: ${JSON.stringify({ meta: { contextTrimmed: true, autoRecovered: true } })}\n\n`)
                        await runStream(true)
                    } else {
                        throw firstErr
                    }
                }

                // Fallback if no streamed chunks were emitted
                if (!accumulatedResponse) {
                    const fallbackResult = await graph.invoke({
                        prompt: fullPrompt,
                        conversationId,
                        agent: targetAgent,
                        imageDataUrl,
                        hasRagDocs,
                        ragFileNames,
                        minimalContext: false
                    })
                    if (fallbackResult?.contextMeta) {
                        emitMetaIfNeeded(fallbackResult.contextMeta)
                    }
                    const fallbackText = fallbackResult?.aiResponse
                    if (!fallbackText) {
                        return sendSSEErrorAndEnd(res, {
                            code: "EMPTY_RESPONSE",
                            status: 500,
                            title: "Empty AI Response",
                            message: "The AI model finished without generating a response.",
                            suggestion: "Please try rephrasing your prompt or clicking Retry.",
                            retryAfterSeconds: null,
                        })
                    }
                    accumulatedResponse = typeof fallbackText === "string" ? fallbackText : JSON.stringify(fallbackText)
                    res.write(`data: ${JSON.stringify({ chunk: accumulatedResponse })}\n\n`)
                }

                res.write("data: [DONE]\n\n")
                res.end()

                if (accumulatedResponse) {
                    await addMessage(conversationId, "assistant", accumulatedResponse)
                    await safePersistMessage(conversationId, "assistant", accumulatedResponse)
                }
                return
            } catch (streamErr) {
                console.error("[Agent] Streaming error:", streamErr)
                const classified = classifyLLMError(streamErr)
                if (accumulatedResponse) {
                    await addMessage(conversationId, "assistant", accumulatedResponse)
                    await safePersistMessage(conversationId, "assistant", accumulatedResponse)
                }
                return sendSSEErrorAndEnd(res, classified)
            }
        }

        // Non-streaming fallback for traditional API clients
        let result
        try {
            result = await graph.invoke({
                prompt: fullPrompt,
                conversationId,
                agent: targetAgent,
                imageDataUrl,
                hasRagDocs,
                ragFileNames,
            })
        } catch (invokeError) {
            console.error("[Agent] Graph invocation error:", invokeError)
            const classified = classifyLLMError(invokeError)
            return res.status(classified.status).json({ error: classified, message: classified.message })
        }

        let response = result?.aiResponse || "I didn't receive a response. Please try again."
        if (typeof response !== "string") {
            response = JSON.stringify(response)
        }

        // Cache assistant response in Redis and persist in Mongo
        await addMessage(conversationId, "assistant", response)
        await safePersistMessage(conversationId, "assistant", response)

        return res.status(200).json(response)
    } catch (error) {
        console.error("[Agent] Controller error:", error)
        const classified = classifyLLMError(error)
        return res.status(classified.status).json({ error: classified, message: classified.message })
    }
}


