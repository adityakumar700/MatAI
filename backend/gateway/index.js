import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import proxy from "express-http-proxy";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";
import  protect  from "./middleware/auth.middleware.js";
import { getCurrentUser } from "./controllers/user.controller.js";
import { proxyWithHeader } from "./utils/proxyWithHeader.js";
dotenv.config();
import morgan from "morgan";

const mongoUri = process.env.AUTH_MONGODB_URI || process.env.MONGODB_URI;
if (mongoUri) {
    mongoose.connect(mongoUri)
        .then(() => console.log("Gateway MongoDB connected (session fallback)"))
        .catch((err) => console.warn("Gateway MongoDB warning:", err.message));
}


const app = express();
const PORT = process.env.PORT || 8000;

app.set("trust proxy", 1);

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

const isAllowedOrigin = (origin) => {
    if (!origin) return true;
    const normalized = origin.replace(/\/+$/, "");
    if (allowedOrigins.includes(normalized)) return true;
    // Allow this project's Vercel preview & production deployments automatically
    if (/^https:\/\/mat[a-z0-9-]*\.vercel\.app$/i.test(normalized)) return true;
    return false;
};

app.use(cors({
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            return callback(null, true);
        }
        return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true
}));
app.use(morgan('dev'))
app.use(cookieParser())
app.use('/auth',proxy(process.env.AUTH_SERVICE_URL || 'http://localhost:8001'))
app.use('/chat',protect,proxyWithHeader(process.env.CHAT_SERVICE_URL || 'http://localhost:8002'))
app.use('/agent',protect,proxyWithHeader(process.env.AGENT_SERVICE_URL || 'http://localhost:8003'))
app.get('/me',protect,getCurrentUser)
app.get("/health", (req, res) => {
    res.status(200).json({ status: "ok" });
});
app.get("/", (req, res) => {
    res.json({ message: "Hello from the gateway!" });
});

app.listen(PORT, () => {
    console.log(`Gateway server is running on port ${PORT}`);
});