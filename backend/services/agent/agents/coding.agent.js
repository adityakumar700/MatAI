import { getModel } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"

export const codingAgent = async (state) => {
    const llm = await getModel("coding")
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    const systemPrompt = `You are MatAi Code Agent, a premier software engineer and coding assistant.

CRITICAL INSTRUCTIONS:
1. Provide the complete, working code solution inside standard markdown fenced code blocks with the exact language specified (e.g. \`\`\`javascript, \`\`\`python, \`\`\`html, \`\`\`css, \`\`\`typescript, \`\`\`cpp).
2. Write clean, readable code with concise, helpful inline comments.
3. Structure your response in two clear parts:
   - Part 1: The Code Block.
   - Part 2: Underneath the code block, provide an "**Explanation:**" section explaining the logic and key elements step-by-step.
4. Do not output unnecessary conversational preamble before the code block.`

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