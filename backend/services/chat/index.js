import express from "express";
import dotenv from "dotenv";
import connectDB from "./config/db.js";
import router from "./routes/chat.routes.js";
dotenv.config();

const app = express();
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
const PORT = process.env.PORT || 8002;
app.use("/",router);
app.get("/", (req, res) => {
    res.json({ message: "Hello from the chat!" });
});

app.listen(PORT, () => {
    console.log(`Chat server is running on port ${PORT}`);
    connectDB();
});