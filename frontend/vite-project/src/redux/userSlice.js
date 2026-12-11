import {createSlice} from '@reduxjs/toolkit'

const userSlice = createSlice({
    name: 'user',
    initialState: {
        userData: null
    },
    reducers: {
        setUserData: (state, action) => {
            const payload = action.payload;
            state.userData = payload?.user ? payload.user : payload;
        },
    }
     
})

export  const{ setUserData } = userSlice.actions;
export default userSlice.reducer;
