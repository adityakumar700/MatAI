import "dotenv/config"
import { ChatGroq } from "@langchain/groq"
import { ChatGoogleGenerativeAI } from "@langchain/google-genai"

export const primaryModel = new ChatGroq({
    model: "openai/gpt-oss-20b",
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

const fallbackModels = [fallbackModel1, fallbackModel2]

// Only add Gemini fallback when an AI Studio API key (AIza...) is configured
if (process.env.GOOGLE_API_KEY?.startsWith("AIza")) {
    fallbackModels.push(
        new ChatGoogleGenerativeAI({
            model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
            apiKey: process.env.GOOGLE_API_KEY,
            maxRetries: 0,
        })
    )
}

// Robust model with immediate fallback across free-tier models
export const robustModel = primaryModel.withFallbacks(fallbackModels)

export const getModel = async () => {
    return robustModel
}

// Multimodal vision model (qwen/qwen3.8-27b supports image_url on Groq)
export const getVisionModel = async () => {
    const visionFallbacks = []
    if (process.env.GOOGLE_API_KEY?.startsWith("AIza")) {
        visionFallbacks.push(
            new ChatGoogleGenerativeAI({
                model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
                apiKey: process.env.GOOGLE_API_KEY,
                maxRetries: 0,
            })
        )
    }
    return visionFallbacks.length > 0
        ? fallbackModel1.withFallbacks(visionFallbacks)
        : fallbackModel1
}

export const getModelWithTools = (tools) => {
    return primaryModel.bindTools(tools).withFallbacks(
        fallbackModels.map((m) => m.bindTools(tools))
    )
}


