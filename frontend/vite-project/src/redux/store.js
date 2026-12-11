import { configureStore } from '@reduxjs/toolkit'
import userReducer from './userSlice'
import conversationReducer from "./conversationSlice.js"
import messageReducer from "./messageSlice.js"
import uiReducer from "./uiSlice.js"

export const store = configureStore({
  reducer: {
    user: userReducer,
    conversations: conversationReducer,
    message: messageReducer,
    ui: uiReducer,
  },
})
