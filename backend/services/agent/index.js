import "dotenv/config";
import express from "express";
import connectDB from "./config/db.js";
import router from "./routes/agent.route.js";

const app = express();
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
const PORT = process.env.PORT || 8003;
app.use("/",router);
app.get("/", (req, res) => {
    res.json({ message: "Hello from the agent!" });
});

app.listen(PORT, () => {
    console.log(`Agent server is running on port ${PORT}`);
    connectDB();
});