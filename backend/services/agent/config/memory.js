import redis from '../../../shared/redis/redis.js'
import { getMessages } from '../utils/getMessages.js'
import { sanitizeHistoryContent } from '../utils/contextManager.js'

export const getMemory = async (conversationId) => {
    if (!conversationId) return []
    try {
        const key = `messages-${conversationId}`
        try {
            const cached = await redis.get(key)
            if (cached) {
                return JSON.parse(cached)
            }
        } catch (redisErr) {
            console.warn("Redis read warning, falling back to database:", redisErr.message)
        }

        const messages = await getMessages(conversationId)
        const formatted = Array.isArray(messages) ? messages.map(m => ({ role: m.role, content: m.content })) : []
        try {
            if (formatted.length > 0) {
                await redis.set(key, JSON.stringify(formatted), "EX", 24 * 60 * 60)
            }
        } catch (redisErr) {
            console.warn("Redis write warning:", redisErr.message)
        }
        return formatted
    } catch (error) {
        console.error("Error fetching memory:", error)
        return []
    }
}

export const addMessage = async (conversationId, role, content) => {
    if (!conversationId || !content) return
    try {
        const key = `messages-${conversationId}`
        let messages = []
        try {
            const rawMessages = await redis.get(key)
            messages = rawMessages ? JSON.parse(rawMessages) : []
        } catch (e) {
            messages = []
        }
        const cleanContent = sanitizeHistoryContent(content)
        messages.push({ role, content: cleanContent })
        if (messages.length > 20) {
            messages.shift()
        }
        await redis.set(key, JSON.stringify(messages), "EX", 24 * 60 * 60)
    } catch (err) {
        console.warn("Error adding message to memory:", err.message)
    }
}