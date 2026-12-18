import { getModel, getVisionModel } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"

export const visionAgent = async (state) => {
    const hasImage = Boolean(state.imageDataUrl)
    const llm = hasImage ? await getVisionModel() : await getModel("vision")
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    const systemPrompt = hasImage
        ? `You are MatAi Vision & Problem-Solving Agent.
The user has uploaded an image or screenshot for you to inspect.

CRITICAL INSTRUCTIONS:
1. Carefully read every visible detail in the image (text, questions, code, equations, errors, UI elements, diagrams).
2. If the image shows a problem, question, homework, or code error:
   - Clearly explain what the problem/question is asking.
   - Provide the complete, accurate step-by-step solution or answer.
3. Keep formatting clean using markdown headings, bullet points, and code blocks where appropriate.`
        : `You are MatAi Vision & Image Agent, specialized in visual concepts, image generation, and creative design.

CRITICAL INSTRUCTIONS:
1. When asked to generate, create, or visualize an image:
   - Formulate a vivid, high-quality descriptive visual prompt in English.
   - Render the live image directly in your response using Pollinations markdown syntax:
     ![Visual](https://image.pollinations.ai/prompt/{url_encoded_prompt}?width=800&height=500&nologo=true)
     (Ensure all spaces inside the URL prompt are replaced with %20).
   - Follow with a concise description of the visual scene, lighting, style, and color palette.
2. If asked to analyze or critique visual layouts, provide structured aesthetic feedback.`

    const { messages, contextMeta } = await buildSummarizedAgentMessages(systemPrompt, history, state.prompt, {
        conversationId: state.conversationId,
        llm,
        minimalContext: state.minimalContext,
        imageDataUrl: state.imageDataUrl
    })

    const response = await llm.invoke(messages)

    return {
        ...state,
        contextMeta,
        aiResponse: response.content
    }
}
