import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";

export const createConversation = async (req, res) => {
    try{
        const userId = req.headers['x-user-id'];
        console.log("User ID from header:", userId);
        const conversation = await Conversation.create({
            userId: userId,
        })
       return res.status(201).json(conversation);
    }
    catch (error) {
        
        return res.status(500).json({ message: "Internal server error" });
    }

}


export const getConversation = async (req, res) => {
    try{
        const userId = req.headers['x-user-id'];
        console.log("User ID from header:", userId);
        const conversations = await Conversation.find({
            userId: userId,
        }).sort({ updatedAt: -1 })
       return res.status(200).json(conversations);
    }
    catch (error) {
        
        return res.status(500).json({ message: "Internal server error" });
    }

}

export const saveMessage = async (req, res) => {
    try{
        const { conversationId, role, content } = req.body;
        const message = await Message.create({
            conversationId: conversationId,
            role: role,
            content: content
        });
        return res.status(201).json(message);
    }
    catch (error) {
        return res.status(500).json({ message: "Internal server error" });
    }
}

export const getMessages = async (req, res) => {
    try{
       const { conversationId } = req.params;
       const messages = await Message.find({ conversationId: conversationId }).sort({ createdAt: 1 });
       return res.status(200).json(messages);
    }
    catch (error) {
        return res.status(500).json({ message: "Internal server error" });
    }
}

export const updateConversation= async (req, res) => {
    try{
        const { conversationId, title } = req.body;
        const conversation = await Conversation.findByIdAndUpdate(conversationId, { title: title }, { new: true });
        return res.status(200).json(conversation);
    }
    catch (error) {
        return res.status(500).json({ message: "Internal server error" });
    }
} 

export const deleteConversation = async (req, res) => {
    try {
        const { conversationId } = req.params;
        const userId = req.headers['x-user-id'];

        await Conversation.findOneAndDelete({ _id: conversationId, userId: userId });
        await Message.deleteMany({ conversationId: conversationId });

        return res.status(200).json({ message: "Conversation deleted successfully" });
    } catch (error) {
        return res.status(500).json({ message: "Internal server error" });
    }
}; 