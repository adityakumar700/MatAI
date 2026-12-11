import Redis from 'ioredis';

const redisUrl = process.env.REDIS_URL || process.env.Redis_URL || "redis://localhost:6379";

const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    ...(redisUrl.startsWith('rediss://') ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy(times) {
        if (times > 5) return null;
        return Math.min(times * 100, 2000);
    }
});

redis.on('connect', () => {
    console.log('Redis connected');
});

redis.on('error', (err) => {
    console.warn('Redis warning:', err.message);
});

export default redis;