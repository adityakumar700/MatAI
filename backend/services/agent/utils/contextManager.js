import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages"
import redis from "../../../shared/redis/redis.js"

// Conservative character budgets tailored for free-tier LLM TPM & context limits
const DEFAULT_MAX_HISTORY_CHARS = 8500
const DEFAULT_MAX_SINGLE_MSG_CHARS = 3000
const DEFAULT_MAX_PROMPT_CHARS = 16000
const MAX_SUMMARY_CHARS = 1400

const summaryMemoryFallback = new Map()

export const estimateTokens = (text) => {
    if (!text || typeof text !== "string") return 0
    return Math.ceil(text.length / 4)
}

/**
 * Strips giant inline base64 data URLs from historical messages so they don't
 * consume the entire context window on subsequent turns.
 */
export const sanitizeHistoryContent = (content) => {
    if (!content || typeof content !== "string") return ""
    return content.replace(/!\[([^\]]*)\]\(data:image\/[^)]+\)/g, (_, alt) => `[Attached Image: ${alt || "image"}]`)
}

const truncateText = (text, maxChars) => {
    if (!text || text.length <= maxChars) return text
    return text.slice(0, maxChars) + "\n...[truncated to fit context window]"
}

/**
 * Builds LangChain messages from system prompt, chat history, and current user prompt
 * while enforcing free-tier context window budgets.
 */
export const buildAgentMessages = (systemPrompt, history = [], currentPrompt = "", options = {}) => {
    const maxHistoryChars = options.minimalContext ? 0 : (options.maxHistoryChars ?? DEFAULT_MAX_HISTORY_CHARS)
    const maxSingleMsgChars = options.maxSingleMsgChars ?? DEFAULT_MAX_SINGLE_MSG_CHARS
    const maxPromptChars = options.minimalContext ? 10000 : (options.maxPromptChars ?? DEFAULT_MAX_PROMPT_CHARS)

    let contextTrimmed = false
    let droppedCount = 0
    let droppedMessages = []

    // Avoid duplicating the current prompt if it was already persisted to history
    const cleanHistory = Array.isArray(history) ? [...history] : []
    const lastHist = cleanHistory[cleanHistory.length - 1]
    if (lastHist && lastHist.role === "user" && sanitizeHistoryContent(lastHist.content) === sanitizeHistoryContent(currentPrompt)) {
        cleanHistory.pop()
    }

    // Select most recent history messages within budget
    const selectedHistory = []
    let historyChars = 0

    for (let i = cleanHistory.length - 1; i >= 0; i--) {
        const msg = cleanHistory[i]
        if (!msg?.content) continue

        let safeContent = sanitizeHistoryContent(msg.content)
        if (safeContent.length > maxSingleMsgChars) {
            safeContent = truncateText(safeContent, maxSingleMsgChars)
            contextTrimmed = true
        }

        if (historyChars + safeContent.length > maxHistoryChars) {
            droppedCount = i + 1
            droppedMessages = cleanHistory.slice(0, droppedCount)
            contextTrimmed = true
            break
        }

        historyChars += safeContent.length
        selectedHistory.unshift({ role: msg.role, content: safeContent })
    }

    let safeCurrentPrompt = sanitizeHistoryContent(currentPrompt)
    if (safeCurrentPrompt.length > maxPromptChars) {
        safeCurrentPrompt = truncateText(safeCurrentPrompt, maxPromptChars)
        contextTrimmed = true
    }

    const messages = [new SystemMessage(systemPrompt)]

    for (const msg of selectedHistory) {
        if (msg.role === "user") {
            messages.push(new HumanMessage(msg.content))
        } else if (msg.role === "assistant") {
            messages.push(new AIMessage(msg.content))
        }
    }

    if (options.imageDataUrl) {
        messages.push(
            new HumanMessage({
                content: [
                    { type: "text", text: safeCurrentPrompt || "Please inspect and explain this image." },
                    { type: "image_url", image_url: { url: options.imageDataUrl } }
                ]
            })
        )
    } else {
        messages.push(new HumanMessage(safeCurrentPrompt))
    }

    const totalChars =
        systemPrompt.length +
        historyChars +
        safeCurrentPrompt.length

    return {
        messages,
        droppedMessages,
        contextMeta: {
            contextTrimmed,
            historySummarized: false,
            droppedCount,
            estimatedTokens: Math.ceil(totalChars / 4),
        }
    }
}

const getSummaryCacheKey = (conversationId) => `summary-${conversationId}`

const readCachedSummary = async (conversationId) => {
    if (!conversationId) return null
    try {
        if (redis.status === "ready") {
            const raw = await redis.get(getSummaryCacheKey(conversationId))
            if (raw) return JSON.parse(raw)
        }
    } catch (_) {}
    return summaryMemoryFallback.get(conversationId) || null
}

const writeCachedSummary = async (conversationId, payload) => {
    if (!conversationId) return
    summaryMemoryFallback.set(conversationId, payload)
    try {
        if (redis.status === "ready") {
            await redis.set(getSummaryCacheKey(conversationId), JSON.stringify(payload), "EX", 24 * 60 * 60)
        }
    } catch (_) {}
}

const buildExtractiveFallbackSummary = (prevSummary, newMessages) => {
    const snippets = newMessages
        .map((m) => {
            const clean = sanitizeHistoryContent(m.content || "").replace(/\s+/g, " ").trim()
            return `${m.role === "user" ? "User" : "Assistant"}: ${clean.slice(0, 140)}`
        })
        .join(" | ")
    const combined = prevSummary ? `${prevSummary}\n${snippets}` : snippets
    return combined.slice(-MAX_SUMMARY_CHARS)
}

/**
 * Summarizes older messages into a compact rolling summary (cached in Redis)
 * before trimming them, preserving full conversational continuity.
 */
export const buildSummarizedAgentMessages = async (systemPrompt, history = [], currentPrompt = "", options = {}) => {
    const base = buildAgentMessages(systemPrompt, history, currentPrompt, options)

    if (options.minimalContext || !base.droppedMessages || base.droppedMessages.length === 0) {
        return {
            messages: base.messages,
            contextMeta: base.contextMeta,
        }
    }

    const { conversationId, llm } = options
    const dropped = base.droppedMessages
    const cached = await readCachedSummary(conversationId)

    let summaryText = ""
    if (cached && cached.coveredCount === dropped.length && cached.summaryText) {
        summaryText = cached.summaryText
    } else {
        const startIdx = cached && cached.coveredCount < dropped.length ? cached.coveredCount : 0
        const prevSummary = startIdx > 0 ? (cached?.summaryText || "") : ""
        const newlyDropped = dropped.slice(startIdx)

        const transcript = newlyDropped
            .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${sanitizeHistoryContent(m.content || "").slice(0, 800)}`)
            .join("\n")
            .slice(0, 6000)

        if (llm) {
            try {
                const summarizer = typeof llm.withConfig === "function"
                    ? llm.withConfig({ tags: ["internal_summarizer"] })
                    : llm

                const summaryPrompt = `Update this concise conversation summary so the assistant remembers all key facts, user preferences, names, decisions, files, and technical context from earlier turns. Keep it under 180 words and factual.

${prevSummary ? `Existing Summary:\n${prevSummary}\n\n` : ""}New Earlier Messages to Merge:
${transcript}

Updated Concise Summary:`

                const res = await summarizer.invoke([new HumanMessage(summaryPrompt)])
                const content = typeof res?.content === "string" ? res.content.trim() : ""
                summaryText = content ? content.slice(0, MAX_SUMMARY_CHARS) : buildExtractiveFallbackSummary(prevSummary, newlyDropped)
            } catch (sumErr) {
                console.warn("[ContextManager] Summary LLM fallback used:", sumErr.message)
                summaryText = buildExtractiveFallbackSummary(prevSummary, newlyDropped)
            }
        } else {
            summaryText = buildExtractiveFallbackSummary(prevSummary, newlyDropped)
        }

        await writeCachedSummary(conversationId, {
            coveredCount: dropped.length,
            summaryText,
        })
    }

    const enrichedMessages = [...base.messages]
    if (summaryText) {
        // Insert rolling summary right after the primary system prompt
        enrichedMessages.splice(
            1,
            0,
            new SystemMessage(`Summary of earlier conversation (preserved before trimming):\n${summaryText}`)
        )
    }

    return {
        messages: enrichedMessages,
        contextMeta: {
            ...base.contextMeta,
            contextTrimmed: false,
            historySummarized: Boolean(summaryText),
            estimatedTokens: base.contextMeta.estimatedTokens + Math.ceil((summaryText?.length || 0) / 4),
        },
    }
}

