import mongoose from "mongoose";
import Conversation from "./conversation.model.js";
const messageSchema = new mongoose.Schema({
     conversationId: {
        type:mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
        required: true,
 },
    role:{
     type: String,
    enum: ["user", "assistant"],


 },
 content:String,
},
    {
     timestamps: true
    }
 );

 const Message = mongoose.model("Message", messageSchema);
 export default Message;
