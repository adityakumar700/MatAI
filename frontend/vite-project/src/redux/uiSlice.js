import { createSlice } from '@reduxjs/toolkit'

const uiSlice = createSlice({
    name: 'ui',
    initialState: {
        artifactOpen: true,
        activeArtifactTab: 'code', // 'code' | 'media' | 'docs' | 'context'
        selectedCodeId: null,
        activeAgent: 'chat',
        quickPrompt: null,
    },
    reducers: {
        setArtifactOpen: (state, action) => {
            state.artifactOpen = action.payload
        },
        toggleArtifactOpen: (state) => {
            state.artifactOpen = !state.artifactOpen
        },
        setActiveArtifactTab: (state, action) => {
            state.activeArtifactTab = action.payload
        },
        setSelectedCodeId: (state, action) => {
            state.selectedCodeId = action.payload
        },
        setActiveAgent: (state, action) => {
            state.activeAgent = action.payload
        },
        setQuickPrompt: (state, action) => {
            state.quickPrompt = action.payload
        },
    },
})

export const {
    setArtifactOpen,
    toggleArtifactOpen,
    setActiveArtifactTab,
    setSelectedCodeId,
    setActiveAgent,
    setQuickPrompt,
} = uiSlice.actions

export default uiSlice.reducer
