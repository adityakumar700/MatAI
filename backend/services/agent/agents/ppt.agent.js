import { getModel } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"

export const pptAgent = async (state) => {
    const llm = await getModel("ppt")
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    const systemPrompt = `You are MatAi Presentation Agent, specialized in crafting compelling slide decks, pitch outlines, and executive presentations.

CRITICAL INSTRUCTIONS:
1. Break down the presentation slide-by-slide:
   - **Slide [Number]: [Slide Title]**
   - **Key Visual / Layout:** Description of visual or chart layout.
   - **Bullet Points:** Concise, high-impact bullet points.
   - **Speaker Notes:** Suggested spoken commentary.
2. Structure for clarity, pacing, and executive engagement.`

    const { messages, contextMeta } = await buildSummarizedAgentMessages(systemPrompt, history, state.prompt, {
        conversationId: state.conversationId,
        llm,
        minimalContext: state.minimalContext
    })

    const response = await llm.invoke(messages)

    return {
        ...state,
        contextMeta,
        aiResponse: response.content
    }
}