import { getModel } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"
import { retrieveRelevantChunks } from "../utils/ragManager.js"

export const pdfAgent = async (state) => {
    const llm = await getModel("pdf")
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    // Retrieve the most relevant chunks from indexed documents in this conversation
    const ragResult = await retrieveRelevantChunks(state.conversationId, state.prompt, { history })

    const systemPrompt = ragResult.hasDocuments
        ? `You are MatAi Document & RAG Assistant, an expert in answering questions accurately from uploaded PDFs and documents.

CRITICAL INSTRUCTIONS:
1. Answer strictly and faithfully based on the Retrieved Document Excerpts provided below.
2. Always cite the page number(s) or source (e.g., [Page 3]) when referencing facts from the document.
3. If the answer is NOT present in the retrieved excerpts, clearly state that the uploaded document excerpts do not contain that detail — do NOT make up facts.
4. Structure your answer clearly with concise headings, bullet points, or tables when helpful.`
        : `You are MatAi Document & PDF Agent, an expert in reading, synthesizing, and structuring documents and contextual data.

CRITICAL INSTRUCTIONS:
1. Structure your answers with clear executive summaries, key takeaways, and structured markdown tables where appropriate.
2. If the user asks about an uploaded PDF or document but none is attached/indexed yet in this chat, politely ask them to upload the PDF using the paperclip button.
3. Keep the layout clean, elegant, and directly focused on the requested document content.`

    const effectivePrompt = ragResult.hasDocuments
        ? `User Question: ${state.prompt}

### Retrieved Document Excerpts (RAG Context):
${ragResult.contextText}`
        : state.prompt

    const { messages, contextMeta } = await buildSummarizedAgentMessages(systemPrompt, history, effectivePrompt, {
        conversationId: state.conversationId,
        llm,
        minimalContext: state.minimalContext,
        maxPromptChars: 14000,
    })

    const response = await llm.invoke(messages)

    return {
        ...state,
        contextMeta: {
            ...contextMeta,
            ragUsed: ragResult.hasDocuments,
            ragFiles: ragResult.files,
            ragRetrieved: ragResult.chunks,
        },
        aiResponse: response.content
    }
}
