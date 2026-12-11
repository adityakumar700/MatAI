import api from "../../utils/axios"

export const getConversation=async()=>{
    try{
        const {data}=await api.get("/chat/get-conversation")
        console.log(data)
        return data || []
    }
    catch(error){
         console.log(error)
         return []
    }
}