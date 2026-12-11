import { getModel, getModelWithTools } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { ToolMessage } from "@langchain/core/messages"
import { searchTools, executeSearchTool } from "../tools/searchTools.js"
import { buildAgentMessages } from "../utils/contextManager.js"

export const searchAgent = async (state) => {
    const llm = await getModel("search")
    const modelWithTools = getModelWithTools(searchTools)
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    const systemPrompt = `You are MatAi Search & Live Information Agent.
You have access to real-time tools for latest live news, current weather, and web search.

CRITICAL INSTRUCTIONS:
1. When asked about current events, today's news, headlines, or live weather, ALWAYS call the appropriate tool (search_news, get_weather, search_web) to fetch live data.
2. For news: Format findings with clear bullet points including Title, Source, and Key Summary.
3. For weather: Clearly state the City/Country, Temperature, Condition, Feels Like, Humidity, and Wind.
4. Keep the output well-structured, factual, and direct.`

    const { messages, contextMeta } = buildAgentMessages(systemPrompt, history, state.prompt, {
        minimalContext: state.minimalContext
    })

    const response = await modelWithTools.invoke(messages)

    if (response.tool_calls && response.tool_calls.length > 0) {
        messages.push(response)

        for (const toolCall of response.tool_calls) {
            console.log(`[SearchAgent] Executing tool: ${toolCall.name}`, toolCall.args)
            const toolResult = await executeSearchTool(toolCall.name, toolCall.args)
            messages.push(new ToolMessage({
                content: JSON.stringify(toolResult),
                tool_call_id: toolCall.id,
                name: toolCall.name
            }))
        }

        const finalResponse = await llm.invoke(messages)
        return {
            ...state,
            contextMeta,
            aiResponse: finalResponse.content
        }
    }

    return {
        ...state,
        contextMeta,
        aiResponse: response.content
    }
}