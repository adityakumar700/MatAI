import api from "../../utils/axios";

const getCurrentUser = async () => {
    try{
        const { data } = await api.get("/me")
        console.log(data)
        return data?.user || data;
    }
    catch(err){
        console.log(err)
        return null;
    }
}
export default getCurrentUser