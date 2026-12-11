import { response } from "express"
import { getModel } from "../config/llmmodels.js"


export const router = async (state) => {
    // If user explicitly chose an agent, route directly
    if (state.agent && state.agent !== "auto" && state.agent !== "chat") {
        return {
            ...state,
            agent: state.agent.trim().toLowerCase()
        }
    }

    try {
        const llm = await getModel("router")
        const ragHint = state.hasRagDocs && Array.isArray(state.ragFileNames) && state.ragFileNames.length > 0
            ? `\nActive Uploaded Documents in this conversation: ${state.ragFileNames.join(", ")}\n- If the user asks about the uploaded PDF, document, file, pages, sections, or follow-up questions about those documents, choose: pdf\n`
            : ""

        const prompt = `You are an agent router.
       
Available agents are:
- chat: general conversation, explanations, learning, conceptual questions.
- search: current events, latest news, live weather, web search, real-time facts.
- coding: generate code, debug code, software architecture, scripts.
- pdf: questions about uploaded PDFs, documents, files, document summaries, or document Q&A.
- ppt: presentations, slide decks.
- vision: image descriptions, image generation concepts, uploaded image analysis.
${ragHint}
User Query:
"${state.prompt}"

Return ONLY one word: chat, search, coding, pdf, ppt, or vision.`

        const response = await llm.invoke(prompt)
        const raw = (response.content || "").toLowerCase().trim()

        let chosen = "chat"
        if (raw.includes("search") || raw.includes("news") || raw.includes("weather")) {
            chosen = "search"
        } else if (raw.includes("coding") || raw.includes("code")) {
            chosen = "coding"
        } else if (raw.includes("vision") || raw.includes("image")) {
            chosen = "vision"
        } else if (raw.includes("pdf") || raw.includes("doc")) {
            chosen = "pdf"
        } else if (raw.includes("ppt") || raw.includes("presentation")) {
            chosen = "ppt"
        }

        return {
            ...state,
            agent: chosen
        }
    } catch (e) {
        console.warn("[Router] Routing fallback to chat:", e.message)
        return {
            ...state,
            agent: "chat"
        }
    }
}
