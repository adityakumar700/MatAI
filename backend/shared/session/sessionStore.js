export function createSessionStore(mongoose, redis) {
    const sessionSchema = new mongoose.Schema({
        sessionId: { type: String, required: true, unique: true, index: true },
        data: { type: String, required: true },
        expiresAt: { type: Date, required: true, index: { expires: 0 } },
    });

    const SessionModel =
        mongoose.models.Session || mongoose.model("Session", sessionSchema);

    const saveSession = async (sessionId, payloadObj, ttlSeconds = 7 * 24 * 60 * 60) => {
        const serialized = JSON.stringify(payloadObj);

        // 1. Try Redis cache (non-fatal if Upstash/Redis is momentarily unavailable)
        try {
            if (redis.status === "end" || redis.status === "close") {
                await redis.connect().catch(() => {});
            }
            if (redis.status === "ready" || redis.status === "connect") {
                await redis.set(`session-${sessionId}`, serialized, "EX", ttlSeconds);
            }
        } catch (redisErr) {
            console.warn("[Session] Redis write failed, relying on MongoDB session store:", redisErr.message);
        }

        // 2. Always persist in MongoDB as reliable fallback
        if (mongoose.connection.readyState === 1) {
            const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
            await SessionModel.findOneAndUpdate(
                { sessionId },
                { sessionId, data: serialized, expiresAt },
                { upsert: true, new: true }
            );
        }
    };

    const getSession = async (sessionId) => {
        if (!sessionId) return null;

        // 1. Try Redis first
        try {
            if (redis.status === "ready" || redis.status === "connect") {
                const cached = await redis.get(`session-${sessionId}`);
                if (cached) return JSON.parse(cached);
            }
        } catch (redisErr) {
            console.warn("[Session] Redis read failed, falling back to MongoDB:", redisErr.message);
        }

        // 2. Fallback to MongoDB
        if (mongoose.connection.readyState === 1) {
            const doc = await SessionModel.findOne({
                sessionId,
                expiresAt: { $gt: new Date() },
            }).lean();
            if (doc?.data) {
                // Re-warm Redis if available
                try {
                    if (redis.status === "ready") {
                        const ttl = Math.max(60, Math.floor((new Date(doc.expiresAt).getTime() - Date.now()) / 1000));
                        await redis.set(`session-${sessionId}`, doc.data, "EX", ttl);
                    }
                } catch (_) {}
                return JSON.parse(doc.data);
            }
        }

        return null;
    };

    const deleteSession = async (sessionId) => {
        if (!sessionId) return;
        try {
            if (redis.status === "ready" || redis.status === "connect") {
                await redis.del(`session-${sessionId}`);
            }
        } catch (_) {}

        if (mongoose.connection.readyState === 1) {
            await SessionModel.deleteOne({ sessionId }).catch(() => {});
        }
    };

    return { saveSession, getSession, deleteSession };
}
