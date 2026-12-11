/**
 * Classifies LLM provider errors (Groq, Gemini, OpenAI, network, etc.)
 * into structured, user-friendly error payloads for both SSE and JSON responses.
 */

const collectErrorDetails = (err, depth = 0, seen = new Set()) => {
    if (!err || depth > 4 || seen.has(err)) return { messages: [], statuses: [], codes: [] }
    if (typeof err === "object") seen.add(err)

    const messages = []
    const statuses = []
    const codes = []

    if (typeof err === "string") {
        messages.push(err)
        return { messages, statuses, codes }
    }

    if (err.message) messages.push(String(err.message))
    if (err.statusText) messages.push(String(err.statusText))
    if (err.error?.message) messages.push(String(err.error.message))
    if (err.response?.data?.error?.message) messages.push(String(err.response.data.error.message))
    if (err.response?.data?.message) messages.push(String(err.response.data.message))

    const status = err.status || err.statusCode || err.response?.status
    if (status) statuses.push(Number(status))

    const code = err.code || err.error?.code || err.error?.type || err.response?.data?.error?.code
    if (code) codes.push(String(code))

    if (Array.isArray(err.errors)) {
        for (const sub of err.errors) {
            const subInfo = collectErrorDetails(sub, depth + 1, seen)
            messages.push(...subInfo.messages)
            statuses.push(...subInfo.statuses)
            codes.push(...subInfo.codes)
        }
    }

    if (err.cause) {
        const causeInfo = collectErrorDetails(err.cause, depth + 1, seen)
        messages.push(...causeInfo.messages)
        statuses.push(...causeInfo.statuses)
        codes.push(...causeInfo.codes)
    }

    return { messages, statuses, codes }
}

const parseRetryAfterSeconds = (text) => {
    if (!text) return null

    // e.g. "Please try again in 2.6325s" or "1m30s" or "500ms"
    const minSecMatch = text.match(/try again in\s+(\d+)m([\d.]+)s/i)
    if (minSecMatch) {
        return Math.ceil(Number(minSecMatch[1]) * 60 + Number(minSecMatch[2]))
    }

    const secMatch = text.match(/try again in\s+([\d.]+)\s*s\b/i)
    if (secMatch) {
        return Math.max(1, Math.ceil(Number(secMatch[1])))
    }

    const msMatch = text.match(/try again in\s+([\d.]+)\s*ms\b/i)
    if (msMatch) {
        return Math.max(1, Math.ceil(Number(msMatch[1]) / 1000))
    }

    const retryAfterMatch = text.match(/retry[-_ ]?after[:\s]+([\d.]+)/i)
    if (retryAfterMatch) {
        return Math.max(1, Math.ceil(Number(retryAfterMatch[1])))
    }

    return null
}

export const classifyLLMError = (err) => {
    const { messages, statuses, codes } = collectErrorDetails(err)
    const combinedText = messages.join(" | ")
    const lower = combinedText.toLowerCase()
    const statusSet = new Set(statuses)
    const codeLower = codes.map(c => c.toLowerCase())

    // 1. Context Window / Token / Payload Limit Errors
    const isContextLimit =
        statusSet.has(413) ||
        codeLower.includes("context_length_exceeded") ||
        codeLower.includes("string_above_max_length") ||
        lower.includes("context_length_exceeded") ||
        lower.includes("maximum context length") ||
        lower.includes("context window") ||
        lower.includes("request too large") ||
        lower.includes("payload too large") ||
        lower.includes("prompt is too long") ||
        lower.includes("exceeds the maximum number of tokens") ||
        lower.includes("reduce the length of the messages") ||
        lower.includes("too many tokens") ||
        (lower.includes("tokens per minute (tpm)") && lower.includes("requested") && /requested\s+\d{4,}/.test(lower) && !lower.includes("used 0"))

    // Distinguish between "single request too big for TPM/context" vs "rate limit hit"
    const isSingleRequestTooLargeForTier =
        lower.includes("request too large for model") ||
        lower.includes("please reduce your message size") ||
        (lower.includes("limit") && lower.includes("requested") && (() => {
            const lim = lower.match(/limit\s+(\d+)/)
            const req = lower.match(/requested\s+(\d+)/)
            return lim && req && Number(req[1]) > Number(lim[1])
        })())

    if (isSingleRequestTooLargeForTier || (isContextLimit && !lower.includes("rate limit reached"))) {
        return {
            code: "CONTEXT_WINDOW_FULL",
            status: 413,
            title: "Context Window Full",
            message: "This conversation or attached file exceeds the free model's token/context window limit.",
            suggestion: "Start a New Chat to clear conversation history, or send a shorter prompt or smaller file.",
            retryAfterSeconds: null,
        }
    }

    // 2. Daily / Billing Quota Exhausted
    const isQuotaExhausted =
        codeLower.includes("insufficient_quota") ||
        lower.includes("insufficient_quota") ||
        lower.includes("exceeded your current quota") ||
        lower.includes("credit balance") ||
        lower.includes("billing") && lower.includes("quota") ||
        lower.includes("daily limit") ||
        lower.includes("tokens per day") ||
        lower.includes("requests per day")

    if (isQuotaExhausted) {
        return {
            code: "QUOTA_EXHAUSTED",
            status: 429,
            title: "Free API Quota Exhausted",
            message: "The free-tier API quota for this LLM provider has been used up for now.",
            suggestion: "Wait for your free quota to reset, or update your API key in backend/services/agent/.env.",
            retryAfterSeconds: parseRetryAfterSeconds(combinedText),
        }
    }

    // 3. Rate Limit Exceeded (429 / RPM / TPM / RESOURCE_EXHAUSTED)
    const isRateLimit =
        statusSet.has(429) ||
        codeLower.includes("rate_limit_exceeded") ||
        codeLower.includes("resource_exhausted") ||
        lower.includes("ratelimitquotaexhaustederror") ||
        lower.includes("rate limit") ||
        lower.includes("rate_limit_exceeded") ||
        lower.includes("resource_exhausted") ||
        lower.includes("too many requests") ||
        lower.includes("tokens per minute") ||
        lower.includes("requests per minute")

    if (isRateLimit) {
        const retryAfterSeconds = parseRetryAfterSeconds(combinedText) || 10
        return {
            code: "RATE_LIMIT_EXCEEDED",
            status: 429,
            title: "API Rate Limit Reached",
            message: "Free-tier rate limit reached (too many requests or tokens per minute across fallback models).",
            suggestion: `Please wait ~${retryAfterSeconds} seconds before sending another message.`,
            retryAfterSeconds,
        }
    }

    // 4. Invalid / Missing API Key
    const isAuthError =
        statusSet.has(401) ||
        statusSet.has(403) ||
        codeLower.includes("invalid_api_key") ||
        lower.includes("invalid api key") ||
        lower.includes("api_key_invalid") ||
        lower.includes("api key not valid") ||
        lower.includes("api key not found") ||
        lower.includes("incorrect api key") ||
        lower.includes("unauthorized")

    if (isAuthError) {
        return {
            code: "INVALID_API_KEY",
            status: 401,
            title: "Invalid or Missing API Key",
            message: "The LLM provider rejected the API key. It may be missing, expired, or invalid.",
            suggestion: "Check GROQ_API_KEY / GOOGLE_API_KEY in backend/services/agent/.env and restart the agent service.",
            retryAfterSeconds: null,
        }
    }

    // 5. Model Not Found / Deprecated
    const isModelNotFound =
        statusSet.has(404) ||
        codeLower.includes("model_not_found") ||
        lower.includes("model_not_found") ||
        lower.includes("decommissioned") ||
        lower.includes("no longer available") ||
        lower.includes("not found for api version")

    if (isModelNotFound) {
        return {
            code: "MODEL_NOT_FOUND",
            status: 404,
            title: "AI Model Unavailable",
            message: "The configured AI model could not be found or is no longer supported on this tier.",
            suggestion: "Update the model name in backend/services/agent/config/llmmodels.js.",
            retryAfterSeconds: null,
        }
    }

    // 6. Service Unavailable / Network / Timeout
    const isNetworkOrUnavailable =
        statusSet.has(502) ||
        statusSet.has(503) ||
        statusSet.has(504) ||
        codeLower.includes("econnrefused") ||
        codeLower.includes("etimedout") ||
        codeLower.includes("enotfound") ||
        lower.includes("overloaded") ||
        lower.includes("service unavailable") ||
        lower.includes("timeout") ||
        lower.includes("fetch failed") ||
        lower.includes("network")

    if (isNetworkOrUnavailable) {
        return {
            code: "SERVICE_UNAVAILABLE",
            status: 503,
            title: "AI Service Temporarily Unavailable",
            message: "The LLM provider or network is temporarily overloaded or unreachable.",
            suggestion: "Wait a moment and click Retry.",
            retryAfterSeconds: 5,
        }
    }

    // 7. Generic Fallback
    return {
        code: "INTERNAL_ERROR",
        status: 500,
        title: "Agent Request Failed",
        message: combinedText ? combinedText.slice(0, 220) : "An unexpected error occurred while generating the response.",
        suggestion: "Try sending your message again or start a new chat.",
        retryAfterSeconds: null,
    }
}
