import mongoose from "mongoose";

const documentChunkSchema = new mongoose.Schema(
    {
        conversationId: {
            type: String,
            required: true,
            index: true,
        },
        fileName: {
            type: String,
            required: true,
        },
        fileType: {
            type: String,
            default: "application/pdf",
        },
        chunkIndex: {
            type: Number,
            required: true,
        },
        pageNumber: {
            type: Number,
            default: 1,
        },
        totalPages: {
            type: Number,
            default: 1,
        },
        content: {
            type: String,
            required: true,
        },
        terms: {
            type: Map,
            of: Number,
            default: {},
        },
        termCount: {
            type: Number,
            default: 0,
        },
    },
    {
        timestamps: true,
    }
);

documentChunkSchema.index({ conversationId: 1, fileName: 1, chunkIndex: 1 });

const DocumentChunk = mongoose.model("DocumentChunk", documentChunkSchema);

export default DocumentChunk;
