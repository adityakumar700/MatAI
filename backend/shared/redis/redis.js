import Redis from 'ioredis';

let rawUrl = (process.env.REDIS_URL || process.env.Redis_URL || "redis://localhost:6379")
    .trim()
    .replace(/^['"]|['"]$/g, "");

// Extract URL if user pasted a full redis-cli command (e.g. "redis-cli --tls -u rediss://...")
const urlMatch = rawUrl.match(/rediss?:\/\/\S+/i);
if (urlMatch) {
    rawUrl = urlMatch[0];
}

// Auto-upgrade Upstash URLs to TLS (rediss://) if pasted as redis://
if (rawUrl.includes('upstash.io') && rawUrl.startsWith('redis://')) {
    rawUrl = rawUrl.replace(/^redis:\/\//, 'rediss://');
}

const isRemote = !rawUrl.includes('localhost') && !rawUrl.includes('127.0.0.1');
const useTls = rawUrl.startsWith('rediss://') || rawUrl.includes('upstash.io');

const redis = new Redis(rawUrl, {
    maxRetriesPerRequest: 2,
    commandTimeout: 4000,
    enableReadyCheck: false,
    keepAlive: 10000,
    connectTimeout: 10000,
    ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy(times) {
        if (!isRemote && times > 5) return null;
        return Math.min(times * 250, 5000);
    }
});

redis.on('connect', () => {
    console.log('Redis connected');
});

redis.on('ready', () => {
    console.log('Redis ready');
});

redis.on('error', (err) => {
    console.warn('Redis warning:', err.message);
});

export default redis;
