import mongoose from "mongoose";

const connectDB = async () => {
    try {
        const uri = process.env.AGENT_MONGODB_URI || process.env.MONGODB_URI;
        await mongoose.connect(uri);
        console.log("Agent MongoDB connected successfully");
    } catch (error) {
        console.error("MongoDB connection error:", error);
    }
};

export default connectDB;