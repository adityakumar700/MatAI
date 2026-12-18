import { getModel, getModelWithTools } from "../config/llmmodels.js"
import { getMemory } from "../config/memory.js"
import { ToolMessage } from "@langchain/core/messages"
import { searchTools, executeSearchTool } from "../tools/searchTools.js"
import { buildSummarizedAgentMessages } from "../utils/contextManager.js"
import { retrieveRelevantChunks } from "../utils/ragManager.js"

export const chatAgent = async (state) => {
    const llm = await getModel("chat")
    const modelWithTools = getModelWithTools(searchTools)
    const history = state.minimalContext ? [] : ((await getMemory(state.conversationId)) || [])

    let ragResult = { hasDocuments: false, files: [], chunks: [], contextText: "" }
    if (state.hasRagDocs && state.conversationId) {
        ragResult = await retrieveRelevantChunks(state.conversationId, state.prompt, { history, topK: 5, maxChars: 6500 })
    }

    const systemPrompt = `You are MatAi, an intelligent, concise, and helpful AI assistant.
You have access to live real-time tools for weather, news, and web search.${ragResult.hasDocuments ? "\nThe user also has document(s) indexed in this conversation; if their question relates to the uploaded file/PDF, answer faithfully using the Retrieved Document Excerpts and cite page numbers." : ""}

CRITICAL INSTRUCTIONS:
1. Focus strictly and exclusively on the user's specific prompt.
2. Directly answer what was asked without unnecessary preamble, filler, or fluff.
3. If the user asks about live weather, current news, or real-time events, use the available tools to fetch accurate real-time information.
4. Keep your response relevant, sharp, and easy to read.`

    const effectivePrompt = ragResult.hasDocuments
        ? `${state.prompt}\n\n### Retrieved Document Excerpts (if relevant):\n${ragResult.contextText}`
        : state.prompt

    const { messages, contextMeta } = await buildSummarizedAgentMessages(systemPrompt, history, effectivePrompt, {
        conversationId: state.conversationId,
        llm,
        minimalContext: state.minimalContext
    })

    const response = await modelWithTools.invoke(messages)

    const enrichedMeta = {
        ...contextMeta,
        ...(ragResult.hasDocuments ? {
            ragUsed: true,
            ragFiles: ragResult.files,
            ragRetrieved: ragResult.chunks,
        } : {}),
    }

    if (response.tool_calls && response.tool_calls.length > 0) {
        messages.push(response)

        for (const toolCall of response.tool_calls) {
            console.log(`[ChatAgent] Executing tool: ${toolCall.name}`, toolCall.args)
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
            contextMeta: enrichedMeta,
            aiResponse: finalResponse.content
        }
    }

    return {
        ...state,
        contextMeta: enrichedMeta,
        aiResponse: response.content
    }
}