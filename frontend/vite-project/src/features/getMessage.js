import api from '../../utils/axios.js'

async function getMessage(id) {
    try{
       const {data}=await api.get(`/chat/get-messages/${id}`)
       console.log(data)
       return data || []
    }catch(error){
      console.log(error)
      return []
    }
}

export default getMessage
