import mongoose from 'mongoose'
import redis from '../../shared/redis/redis.js'
import { createSessionStore } from '../../shared/session/sessionStore.js'

const { getSession } = createSessionStore(mongoose, redis)

const protect = async (req, res, next) => {
    try {
        const sessionId = req.cookies?.session
        if (!sessionId) {
            return res.status(401).json({ message: "Unauthorized" })
        }
        const session = await getSession(sessionId)
        if (!session) {
            return res.status(401).json({ message: "Session expired" })
        }
        req.user = session
        next()
    }
    catch (err) {
        return res.status(500).json({ message: "Internal server error" })
    }
}
export default protect

