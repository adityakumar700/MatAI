import api from "../../utils/axios"

export const updateConversation = async (conversationId, title) => {
    try {
        const { data } = await api.post("/chat/update-conversation", { conversationId, title })
        return data
    } catch (error) {
        console.error("Error updating conversation title:", error)
        return null
    }
}
