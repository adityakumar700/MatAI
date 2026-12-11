import mongoose from "mongoose";
import redis from "../../../shared/redis/redis.js";
import DocumentChunk from "../models/documentChunk.model.js";

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 180;
const MAX_RAG_CONTEXT_CHARS = 8500; // ~2,100 tokens, safe for free-tier 8k TPM
const MAX_CHUNKS_PER_DOC = 400;

const STOPWORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "been", "by", "can", "could",
    "did", "do", "does", "for", "from", "had", "has", "have", "he", "her",
    "here", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just",
    "may", "me", "more", "most", "my", "no", "not", "of", "on", "or", "our",
    "out", "pdf", "please", "file", "document", "page", "pages", "say", "says",
    "she", "should", "so", "some", "such", "tell", "than", "that", "the",
    "their", "them", "then", "there", "these", "they", "this", "to", "up",
    "us", "was", "we", "were", "what", "when", "where", "which", "who",
    "why", "will", "with", "would", "you", "your", "explain", "describe",
    "summarize", "summary", "about", "give", "answer", "question"
]);

// Fallback in-memory store if both Redis and Mongo are unavailable in local dev
const memoryChunkFallback = new Map();

const normalizeToken = (word) => {
    let w = word.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (w.length > 4 && w.endsWith("ing")) w = w.slice(0, -3);
    else if (w.length > 3 && w.endsWith("ed")) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith("es")) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith("s")) w = w.slice(0, -1);
    return w;
};

export const tokenizeForRag = (text, { keepStopwords = false } = {}) => {
    if (!text || typeof text !== "string") return [];
    const rawWords = text.toLowerCase().match(/[a-z0-9]+/g) || [];
    const tokens = [];
    for (const raw of rawWords) {
        if (!keepStopwords && STOPWORDS.has(raw)) continue;
        const norm = normalizeToken(raw);
        if (norm.length >= 2 && (keepStopwords || !STOPWORDS.has(norm))) {
            tokens.push(norm);
        }
    }
    return tokens;
};

const buildTermFreq = (tokens) => {
    const freq = {};
    for (const t of tokens) {
        freq[t] = (freq[t] || 0) + 1;
    }
    return freq;
};

/**
 * Splits text cleanly along paragraph, newline, or sentence boundaries
 * with overlap so retrieval preserves context across chunk borders.
 */
export const splitTextIntoChunks = (text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) => {
    const clean = (text || "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!clean) return [];
    if (clean.length <= chunkSize) return [clean];

    const chunks = [];
    let start = 0;

    while (start < clean.length) {
        let end = Math.min(start + chunkSize, clean.length);

        if (end < clean.length) {
            const windowText = clean.slice(start, end);
            const minBreak = Math.floor(chunkSize * 0.45);
            const paraBreak = windowText.lastIndexOf("\n\n");
            const lineBreak = windowText.lastIndexOf("\n");
            const sentBreak = Math.max(windowText.lastIndexOf(". "), windowText.lastIndexOf("? "), windowText.lastIndexOf("! "));
            const spaceBreak = windowText.lastIndexOf(" ");

            if (paraBreak >= minBreak) end = start + paraBreak + 2;
            else if (sentBreak >= minBreak) end = start + sentBreak + 2;
            else if (lineBreak >= minBreak) end = start + lineBreak + 1;
            else if (spaceBreak >= minBreak) end = start + spaceBreak + 1;
        }

        const slice = clean.slice(start, end).trim();
        if (slice) chunks.push(slice);

        if (end >= clean.length) break;
        const nextStart = end - overlap;
        start = nextStart > start ? nextStart : end;
    }

    return chunks;
};

const getRedisKey = (conversationId) => `rag-chunks-${conversationId}`;

const loadConversationChunks = async (conversationId) => {
    if (!conversationId) return [];

    // 1. Try Redis cache first
    try {
        if (redis.status === "ready") {
            const cached = await redis.get(getRedisKey(conversationId));
            if (cached) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed)) return parsed;
            }
        }
    } catch (err) {
        console.warn("[RAG] Redis read warning:", err.message);
    }

    // 2. Fallback to MongoDB
    if (mongoose.connection.readyState === 1) {
        try {
            const docs = await DocumentChunk.find({ conversationId })
                .sort({ fileName: 1, chunkIndex: 1 })
                .lean();
            if (docs.length > 0) {
                const normalized = docs.map((d) => ({
                    fileName: d.fileName,
                    fileType: d.fileType,
                    chunkIndex: d.chunkIndex,
                    pageNumber: d.pageNumber,
                    totalPages: d.totalPages,
                    content: d.content,
                    terms: d.terms instanceof Map ? Object.fromEntries(d.terms) : (d.terms || {}),
                    termCount: d.termCount || 0,
                }));
                try {
                    if (redis.status === "ready") {
                        await redis.set(getRedisKey(conversationId), JSON.stringify(normalized), "EX", 24 * 60 * 60);
                    }
                } catch (_) {}
                return normalized;
            }
        } catch (err) {
            console.warn("[RAG] Mongo read warning:", err.message);
        }
    }

    // 3. Fallback to in-memory map
    return memoryChunkFallback.get(conversationId) || [];
};

const saveConversationChunks = async (conversationId, fileName, newDocChunks) => {
    const existing = await loadConversationChunks(conversationId);
    const merged = [
        ...existing.filter((c) => c.fileName !== fileName),
        ...newDocChunks,
    ];

    memoryChunkFallback.set(conversationId, merged);

    // Save in MongoDB if connected
    if (mongoose.connection.readyState === 1) {
        try {
            await DocumentChunk.deleteMany({ conversationId, fileName });
            if (newDocChunks.length > 0) {
                await DocumentChunk.insertMany(
                    newDocChunks.map((c) => ({
                        conversationId,
                        ...c,
                    }))
                );
            }
        } catch (err) {
            console.warn("[RAG] Mongo write warning:", err.message);
        }
    }

    // Cache full list in Redis
    try {
        if (redis.status === "ready") {
            await redis.set(getRedisKey(conversationId), JSON.stringify(merged), "EX", 24 * 60 * 60);
        }
    } catch (err) {
        console.warn("[RAG] Redis write warning:", err.message);
    }

    return merged;
};

/**
 * Indexes a PDF (with page numbers) or text file into overlapping searchable chunks.
 */
export const indexDocumentForRag = async ({
    conversationId,
    fileName,
    fileType = "application/pdf",
    pages = null,
    fullText = "",
}) => {
    if (!conversationId || !fileName) {
        return { totalChunks: 0, totalPages: 0, extractedChars: 0 };
    }

    const pageEntries = Array.isArray(pages) && pages.length > 0
        ? pages
        : [{ num: 1, text: fullText || "" }];

    const totalPages = pageEntries.length;
    const chunks = [];
    let chunkIndex = 0;
    let extractedChars = 0;

    for (const page of pageEntries) {
        const pageText = (page.text || "").trim();
        if (!pageText) continue;
        extractedChars += pageText.length;

        const pageSlices = splitTextIntoChunks(pageText);
        for (const slice of pageSlices) {
            if (chunks.length >= MAX_CHUNKS_PER_DOC) break;
            const tokens = tokenizeForRag(slice);
            chunks.push({
                fileName,
                fileType,
                chunkIndex: chunkIndex++,
                pageNumber: page.num || 1,
                totalPages,
                content: slice,
                terms: buildTermFreq(tokens),
                termCount: tokens.length,
            });
        }
        if (chunks.length >= MAX_CHUNKS_PER_DOC) break;
    }

    if (chunks.length > 0) {
        await saveConversationChunks(conversationId, fileName, chunks);
    }

    return {
        fileName,
        totalChunks: chunks.length,
        totalPages,
        extractedChars,
    };
};

export const getIndexedDocumentSummary = async (conversationId) => {
    const chunks = await loadConversationChunks(conversationId);
    if (!chunks.length) return [];

    const byFile = new Map();
    for (const c of chunks) {
        const entry = byFile.get(c.fileName) || {
            name: c.fileName,
            fileType: c.fileType,
            totalPages: c.totalPages || 1,
            totalChunks: 0,
        };
        entry.totalChunks += 1;
        entry.totalPages = Math.max(entry.totalPages, c.pageNumber || 1);
        byFile.set(c.fileName, entry);
    }
    return Array.from(byFile.values());
};

const extractRequestedPages = (query) => {
    const pages = new Set();
    const matches = (query || "").matchAll(/\b(?:page|pg|p\.?)\s*(\d+)(?:\s*[-–to]+\s*(\d+))?/gi);
    for (const m of matches) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(Number(m[2]), start + 5) : start;
        for (let p = start; p <= end; p++) {
            if (p > 0) pages.add(p);
        }
    }
    return pages;
};

const isOverviewQuery = (query, queryTokens) => {
    if (!query) return true;
    const overviewPattern = /\b(summar\w*|overview|what is (?:this|the) (?:pdf|doc|document|file)|about|main points?|key takeaways?|outline|entire|whole|highlights?|tldr|explain (?:this|the) (?:pdf|doc|document|file))\b/i;
    if (overviewPattern.test(query) && queryTokens.length <= 3) return true;
    if (queryTokens.length === 0) return true;
    return false;
};

/**
 * Retrieves the most relevant chunks from all documents indexed in this conversation
 * using BM25 + bigram phrase matching + page targeting + overview sampling.
 */
export const retrieveRelevantChunks = async (conversationId, query, options = {}) => {
    const allChunks = await loadConversationChunks(conversationId);
    if (!allChunks.length) {
        return {
            hasDocuments: false,
            files: [],
            chunks: [],
            contextText: "",
        };
    }

    const maxChars = options.maxChars ?? MAX_RAG_CONTEXT_CHARS;
    const topK = options.topK ?? 7;

    const files = await getIndexedDocumentSummary(conversationId);
    let queryTokens = tokenizeForRag(query);

    // If user asked a follow-up with only pronouns ("explain that more"), expand from recent history
    if (queryTokens.length === 0 && Array.isArray(options.history) && options.history.length > 0) {
        const recentText = options.history
            .slice(-2)
            .map((h) => h.content || "")
            .join(" ");
        queryTokens = tokenizeForRag(recentText).slice(0, 12);
    }

    const requestedPages = extractRequestedPages(query);
    const overviewMode = isOverviewQuery(query, queryTokens) && requestedPages.size === 0;

    let selected = [];

    if (overviewMode) {
        // Sample evenly across the document so summaries cover beginning, middle, and conclusion
        const targetSampleCount = Math.min(allChunks.length, 8);
        const step = allChunks.length / targetSampleCount;
        const pickedIndices = new Set();
        for (let i = 0; i < targetSampleCount; i++) {
            const idx = Math.min(allChunks.length - 1, Math.floor(i * step));
            pickedIndices.add(idx);
        }
        selected = Array.from(pickedIndices).map((idx) => ({
            ...allChunks[idx],
            score: 1,
        }));
    } else {
        // Compute BM25 across chunks
        const N = allChunks.length;
        const avgLen =
            allChunks.reduce((sum, c) => sum + (c.termCount || 1), 0) / Math.max(1, N);
        const k1 = 1.5;
        const b = 0.75;

        // Document frequency per query token
        const uniqueQueryTokens = Array.from(new Set(queryTokens));
        const df = {};
        for (const qt of uniqueQueryTokens) {
            let count = 0;
            for (const c of allChunks) {
                if (c.terms && c.terms[qt] > 0) count++;
            }
            df[qt] = count;
        }

        // Extract clean query phrases/bigrams for exact match bonus
        const lowerQuery = (query || "").toLowerCase().trim();
        const rawWords = lowerQuery.match(/[a-z0-9]{2,}/g) || [];
        const bigrams = [];
        for (let i = 0; i < rawWords.length - 1; i++) {
            if (!STOPWORDS.has(rawWords[i]) || !STOPWORDS.has(rawWords[i + 1])) {
                bigrams.push(`${rawWords[i]} ${rawWords[i + 1]}`);
            }
        }

        const scored = allChunks.map((chunk) => {
            let score = 0;
            const docLen = Math.max(1, chunk.termCount || 1);

            for (const qt of uniqueQueryTokens) {
                const tf = chunk.terms?.[qt] || 0;
                if (tf > 0) {
                    const idf = Math.log(1 + (N - df[qt] + 0.5) / (df[qt] + 0.5));
                    const tfNorm = (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (docLen / avgLen)));
                    score += idf * tfNorm;
                }
            }

            const lowerContent = chunk.content.toLowerCase();
            // Substring / bigram phrase bonus
            for (const bg of bigrams) {
                if (lowerContent.includes(bg)) score += 2.5;
            }
            // Page request boost
            if (requestedPages.has(chunk.pageNumber)) {
                score += 10;
            }

            return { ...chunk, score };
        });

        scored.sort((a, b) => b.score - a.score);

        // If nothing matched strongly, fall back to evenly spaced excerpts + first chunks
        if ((scored[0]?.score || 0) <= 0) {
            const fallbackCount = Math.min(allChunks.length, 6);
            const step = allChunks.length / fallbackCount;
            const picked = new Set();
            for (let i = 0; i < fallbackCount; i++) {
                picked.add(Math.min(allChunks.length - 1, Math.floor(i * step)));
            }
            selected = Array.from(picked).map((idx) => ({ ...allChunks[idx], score: 0.5 }));
        } else {
            const topMatches = scored.slice(0, topK).filter((c) => c.score > 0);
            selected = [...topMatches];

            // Neighbor expansion: include next sequential chunk for the top 2 hits if helpful
            const existingKeys = new Set(selected.map((c) => `${c.fileName}:${c.chunkIndex}`));
            for (const top of topMatches.slice(0, 2)) {
                const nextChunk = allChunks.find(
                    (c) => c.fileName === top.fileName && c.chunkIndex === top.chunkIndex + 1
                );
                if (nextChunk && !existingKeys.has(`${nextChunk.fileName}:${nextChunk.chunkIndex}`)) {
                    existingKeys.add(`${nextChunk.fileName}:${nextChunk.chunkIndex}`);
                    selected.push({ ...nextChunk, score: top.score * 0.5 });
                }
            }
        }
    }

    // Respect total character budget and order excerpts logically by document/page/chunk
    const withinBudget = [];
    let usedChars = 0;
    for (const item of selected) {
        if (usedChars + item.content.length > maxChars && withinBudget.length > 0) break;
        withinBudget.push(item);
        usedChars += item.content.length;
    }

    withinBudget.sort((a, b) => {
        if (a.fileName !== b.fileName) return a.fileName.localeCompare(b.fileName);
        return a.chunkIndex - b.chunkIndex;
    });

    const contextText = withinBudget
        .map(
            (c) =>
                `[Source: "${c.fileName}" | Page ${c.pageNumber}/${c.totalPages} | Excerpt #${c.chunkIndex + 1}]\n${c.content}`
        )
        .join("\n\n---\n\n");

    return {
        hasDocuments: true,
        files,
        chunks: withinBudget.map((c) => ({
            fileName: c.fileName,
            pageNumber: c.pageNumber,
            totalPages: c.totalPages,
            chunkIndex: c.chunkIndex,
            score: Number((c.score || 0).toFixed(2)),
        })),
        contextText,
    };
};
