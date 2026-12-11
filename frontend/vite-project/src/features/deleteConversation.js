import api from "../../utils/axios"

export const deleteConversation = async (conversationId) => {
    try {
        const { data } = await api.delete(`/chat/delete-conversation/${conversationId}`)
        return data
    } catch (error) {
        console.error("Error deleting conversation:", error)
        return null
    }
}
