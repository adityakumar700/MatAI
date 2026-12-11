import express from "express";
import dotenv from "dotenv";
import connectDB from "./config/db.js";
dotenv.config();
import router from "./routes/auth.route.js";
const app = express();
app.use(express.json());
const PORT = process.env.PORT || 8001;
app.use("/",router);
app.get("/", (req, res) => {
    res.json({ message: "Hello from the auth!" });
});

app.listen(PORT, () => {
    console.log(`Auth server is running on port ${PORT}`);
    connectDB();
});