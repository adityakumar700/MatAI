import { getModel, getModelWithTools } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { HumanMessage, ToolMessage } from "@langchain/core/messages"
import { searchTools, executeSearchTool } from "../tools/searchTools.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"

const extractCityFromWeatherQuery = (prompt = "") => {
    const match = prompt.match(/(?:weather|temperature|forecast|climate|rain)\s+(?:in|of|at|for)\s+([a-zA-Z\s,.-]{2,40})/i)
    if (match && match[1]) {
        return match[1].replace(/\b(right now|today|currently|please|now)\b/gi, "").trim()
    }
    const cleaned = prompt
        .replace(/\b(what|is|the|current|live|today|weather|temperature|forecast|in|of|at|for|right now)\b/gi, " ")
        .replace(/[?.,!]/g, " ")
        .trim()
    return cleaned || "Delhi"
}

export const searchAgent = async (state) => {
    const llm = await getModel("search")
    const modelWithTools = getModelWithTools(searchTools)
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    const systemPrompt = `You are MatAi Search & Live Information Agent.
You have access to real-time live data for latest news, current weather, and web search.

CRITICAL INSTRUCTIONS:
1. Present the live data retrieved from the tools clearly and accurately.
2. For news: Format findings with clear bullet points including Title, Source, Published Date, and Key Summary (include clickable markdown links if provided).
3. For weather: Clearly state the City/Country, Temperature, Condition, Feels Like, Humidity, and Wind.
4. Never claim you lack real-time browsing when live tool results are provided.`

    const { messages, contextMeta } = await buildSummarizedAgentMessages(systemPrompt, history, state.prompt, {
        conversationId: state.conversationId,
        llm,
        minimalContext: state.minimalContext
    })

    const promptText = (state.prompt || "").trim()
    const isWeatherQuery = /\b(weather|temperature|forecast|humidity|rain)\b/i.test(promptText)
    const isNewsQuery = /\b(news|headline|headlines|latest|breaking|today|current events|trending)\b/i.test(promptText)

    // Fast, deterministic live-data fetch for weather & news so tool execution never depends on model quirkiness
    if (isWeatherQuery) {
        const location = extractCityFromWeatherQuery(promptText)
        console.log(`[SearchAgent] Direct weather fetch for: "${location}"`)
        const weatherData = await executeSearchTool("get_weather", { location })
        messages.push(new HumanMessage(`Live Weather Tool Result for "${location}":\n${JSON.stringify(weatherData, null, 2)}\n\nSummarize this live weather clearly for the user.`))
        const finalResponse = await llm.invoke(messages)
        return {
            ...state,
            contextMeta,
            aiResponse: finalResponse.content
        }
    }

    if (isNewsQuery) {
        console.log(`[SearchAgent] Direct news fetch for: "${promptText}"`)
        const newsData = await executeSearchTool("search_news", { query: promptText })
        messages.push(new HumanMessage(`Live News Tool Result for "${promptText}":\n${JSON.stringify(newsData, null, 2)}\n\nSummarize the latest news headlines clearly with bullet points, sources, and links.`))
        const finalResponse = await llm.invoke(messages)
        return {
            ...state,
            contextMeta,
            aiResponse: finalResponse.content
        }
    }

    // General search: try tool-calling first, fall back to live news/web if model skips tool_calls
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
