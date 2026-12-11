import { Annotation } from "@langchain/langgraph";

export const agentState = Annotation.Root({
    prompt: Annotation(),
    conversationId: Annotation(),
    aiResponse: Annotation(),
    agent: Annotation(),
    imageDataUrl: Annotation(),
    hasRagDocs: Annotation(),
    ragFileNames: Annotation(),
    contextMeta: Annotation(),
    minimalContext: Annotation(),
})



