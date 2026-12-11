import express from "express";
import { createConversation, getConversation, saveMessage, getMessages, updateConversation, deleteConversation } from "../controllers/chat.controller.js";
const router = express.Router();

router.get("/create-conversation", createConversation);
router.get("/get-conversation", getConversation);
router.post("/save-message", saveMessage);
router.get("/get-messages/:conversationId", getMessages);
router.post("/update-conversation",updateConversation);
router.delete("/delete-conversation/:conversationId", deleteConversation);

export default router;