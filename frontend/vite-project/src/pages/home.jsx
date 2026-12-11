import React from 'react'
import{auth, googleProvider} from '../../utils/firebase.js'
import { signInWithPopup } from 'firebase/auth'
import api from '../../utils/axios.js'
import { FaGoogle } from "react-icons/fa6"
import { useSelector,useDispatch } from 'react-redux'
import { setUserData } from '../redux/userSlice.js'
import Sidebar from '../components/Sidebar.jsx'
import ChatArea from '../components/ChatArea.jsx'
import Artifact from '../components/Artifact.jsx'


function home() {

  const {userData}= useSelector(state=>state.user)
  const dispatch = useDispatch()
  console.log(userData)




    const hadledLogin = async(token) => {
           try{
             const {data}=await api.post("/auth/login",{token})
             dispatch(setUserData(data?.user || data))
              console.log(data)
    
    
           }
           catch(err){
            console.log(err)
           }
        }
    
        const googleLogin = async() => {
            const data=await signInWithPopup(auth, googleProvider)
            const token = await data.user.getIdToken()
            console.log(token)
            await hadledLogin(token)
            console.log(data)
        }
    
  return (
    <div className="h-screen flex bg-[#0d0f14] text-white overflow-hidden">
  
  <Sidebar></Sidebar>
  <ChatArea></ChatArea>
  <Artifact></Artifact>
    

     {!userData &&
       <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur">
           <div className="w-[340px] bg-[#13151c]  border border-white/[0.88] rounded-2px p-6 flex flex-col gap-5">
           <div className="flex flex-col gap-2">
              <h2 className="text-[20px] font-semibold text-slate-200 tracking-tight">
                Welcome to MatAI

              </h2>

                <p className="text-[14px] text-slate-600"> Please login to continue</p>
             
           </div>

           <button className="w-full h-12 bg-[#13151c] border border-white/[0.88] rounded-lg flex items-center justify-center gap-2 text-slate-200 hover:bg-[#1e2129] transition-colors cursor-pointer" onClick={googleLogin}>
            <FaGoogle size={20} className="text-white" />
            continue with Google
            </button>
          </div>
       </div>
}
    </div>
  )
}

export default home
