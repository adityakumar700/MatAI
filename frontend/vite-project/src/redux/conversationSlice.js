import {createSlice} from '@reduxjs/toolkit'

const conversationSlice = createSlice({
    name: 'user',
    initialState: {
        conversations: [],
        selectedConversation:null
    },
    reducers: {
        setConversations:(state,action)=>{
            state.conversations=action.payload
        },
        addConversation:(state,action)=>{
           state.conversations.unshift(action.payload) 
        },
        setselectedConversation:(state,action)=>{
           state.selectedConversation=action.payload
        },
        updateConversationTitle:(state,action)=>{
           const { conversationId, title } = action.payload
           const conv = state.conversations?.find(c => c._id === conversationId)
           if (conv) {
               conv.title = title
           }
           if (state.selectedConversation?._id === conversationId) {
               state.selectedConversation = { ...state.selectedConversation, title }
           }
        },
        removeConversation:(state,action)=>{
           const conversationId = action.payload
           state.conversations = state.conversations?.filter(c => c._id !== conversationId) || []
           if (state.selectedConversation?._id === conversationId) {
               state.selectedConversation = state.conversations[0] || null
           }
        }
    }
     
})

export  const{setConversations,addConversation,setselectedConversation,updateConversationTitle,removeConversation } = conversationSlice.actions;
export default conversationSlice.reducer;
