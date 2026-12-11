import {createSlice} from '@reduxjs/toolkit'

const messageSlice = createSlice({
    name: 'message',
    initialState: {
        messages: [],
    },
    reducers: {
        setMessages:(state,action)=>{
            state.messages = action.payload || []
        },
        addMessage:(state,action)=>{
            state.messages.push(action.payload)
        },
        appendLastMessageChunk:(state,action)=>{
            if (state.messages.length > 0) {
                const last = state.messages[state.messages.length - 1]
                if (last && last.role === 'assistant') {
                    last.content = (last.content || '') + action.payload
                }
            }
        },
        updateLastMessage:(state,action)=>{
            if (state.messages.length > 0) {
                const last = state.messages[state.messages.length - 1]
                if (last && last.role === 'assistant') {
                    last.content = action.payload
                }
            }
        },
        setLastMessageError:(state,action)=>{
            if (state.messages.length > 0) {
                const last = state.messages[state.messages.length - 1]
                if (last && last.role === 'assistant') {
                    last.isError = true
                    last.error = action.payload
                }
            }
        },
        setLastMessageMeta:(state,action)=>{
            if (state.messages.length > 0) {
                const last = state.messages[state.messages.length - 1]
                if (last && last.role === 'assistant') {
                    last.meta = { ...(last.meta || {}), ...action.payload }
                }
            }
        },
        removeLastMessage:(state)=>{
            if (state.messages.length > 0) {
                state.messages.pop()
            }
        }
    }
})

export const {
    setMessages,
    addMessage,
    appendLastMessageChunk,
    updateLastMessage,
    setLastMessageError,
    setLastMessageMeta,
    removeLastMessage
} = messageSlice.actions;
export default messageSlice.reducer;


