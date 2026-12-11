import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages"

// Conservative character budgets tailored for free-tier LLM TPM & context limits
const DEFAULT_MAX_HISTORY_CHARS = 9000
const DEFAULT_MAX_SINGLE_MSG_CHARS = 3000
const DEFAULT_MAX_PROMPT_CHARS = 16000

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
        contextMeta: {
            contextTrimmed,
            droppedCount,
            estimatedTokens: Math.ceil(totalChars / 4),
        }
    }
}
