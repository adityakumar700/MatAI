import "dotenv/config"
import { ChatGroq } from "@langchain/groq"
import { ChatGoogleGenerativeAI } from "@langchain/google-genai"

export const primaryModel = new ChatGroq({
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    apiKey: process.env.GROQ_API_KEY,
    temperature: 0.7,
    maxRetries: 0,
})

export const fallbackModel1 = new ChatGroq({
    model: "qwen/qwen3.8-27b",
    apiKey: process.env.GROQ_API_KEY,
    temperature: 0.7,
    maxRetries: 0,
})

export const fallbackModel2 = new ChatGroq({
    model: "openai/gpt-oss-120b",
    apiKey: process.env.GROQ_API_KEY,
    temperature: 0.7,
    maxRetries: 0,
})

export const fallbackModel3 = new ChatGroq({
    model: "llama-3.3-70b-versatile",
    apiKey: process.env.GROQ_API_KEY,
    temperature: 0.7,
    maxRetries: 0,
})

const groqModels = [primaryModel, fallbackModel1, fallbackModel2, fallbackModel3]
const groqFallbacks = [fallbackModel1, fallbackModel2, fallbackModel3]

const geminiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || "").trim()
const hasGemini = geminiKey.startsWith("AIza")

export const geminiModel = hasGemini
    ? new ChatGoogleGenerativeAI({
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
        apiKey: geminiKey,
        temperature: 0.7,
        maxRetries: 0,
    })
    : null

// Fast Groq-first chain with Gemini backup
export const robustGroqFirst = primaryModel.withFallbacks(
    geminiModel ? [...groqFallbacks, geminiModel] : groqFallbacks
)

// Gemini-first chain with Groq backup (for Vision, PDF, PPT, Coding)
export const robustGeminiFirst = geminiModel
    ? geminiModel.withFallbacks(groqModels)
    : robustGroqFirst

export const getModel = async (agent = "chat") => {
    switch (agent) {
        case "vision":
        case "pdf":
        case "ppt":
        case "coding":
            return robustGeminiFirst
        case "chat":
        case "search":
        case "router":
        default:
            return robustGroqFirst
    }
}

// Multimodal vision model: uses Gemini first when AIza... key is set, falls back to Groq Qwen Vision
export const getVisionModel = async () => {
    return geminiModel
        ? geminiModel.withFallbacks([fallbackModel1])
        : fallbackModel1
}

export const getModelWithTools = (tools) => {
    const chain = geminiModel ? [...groqFallbacks, geminiModel] : groqFallbacks
    return primaryModel.bindTools(tools).withFallbacks(
        chain.map((m) => m.bindTools(tools))
    )
}



