import { Router } from "express";
import {
  AskGrantQuestionBody,
  UploadGrantDocumentBody,
} from "@workspace/api-zod";
import { ragStore } from "../lib/rag/store";
import {
  SUGGESTED_QUESTIONS,
  getSeedTopics,
} from "../lib/rag/knowledge-base";
import { openai } from "../lib/openai-client";

const router: Router = Router();

function previewOf(text: string, len = 180): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length <= len ? cleaned : cleaned.slice(0, len - 1) + "\u2026";
}

router.get("/documents", (_req, res) => {
  const docs = ragStore.listDocuments().map((d) => ({
    id: d.id,
    title: d.title,
    chunkCount: ragStore.documentChunkCount(d.id),
    charCount: d.text.length,
    createdAt: d.createdAt,
    preview: previewOf(d.text),
  }));
  res.json(docs);
});

router.post("/documents", (req, res) => {
  const parsed = UploadGrantDocumentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { title, text } = parsed.data;
  const doc = ragStore.addDocument(title, text);
  res.json({
    id: doc.id,
    title: doc.title,
    chunkCount: ragStore.documentChunkCount(doc.id),
    charCount: doc.text.length,
    createdAt: doc.createdAt,
    preview: previewOf(doc.text),
  });
});

router.get("/stats", (_req, res) => {
  res.json({
    documentCount: ragStore.listDocuments().length,
    chunkCount: ragStore.totalChunks(),
    topicCount: getSeedTopics().length,
    topics: getSeedTopics(),
  });
});

router.get("/suggested-questions", (_req, res) => {
  res.json(SUGGESTED_QUESTIONS);
});

router.post("/ask", async (req, res) => {
  const parsed = AskGrantQuestionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { question } = parsed.data;

  // 1. Retrieve top-K relevant chunks from the in-memory vector store.
  const retrieved = ragStore.search(question, 4);

  // 2. Build a grounded prompt: system instructions + numbered context chunks.
  const contextBlock = retrieved
    .map(
      (c, i) =>
        `[Source ${i + 1}] ${c.documentTitle} (chunk ${c.chunkIndex + 1})\n${c.text}`,
    )
    .join("\n\n");

  const systemPrompt = `You are a calm, knowledgeable assistant for people navigating grant applications.
You answer questions using ONLY the context provided below. If the context does not contain the answer, say you do not have that information in the knowledge base and suggest what kind of document the user might add.
Cite sources inline as [Source 1], [Source 2], etc., matching the numbered context blocks.
Keep answers concise and practical. Use short paragraphs or bullet points when helpful.`;

  const userPrompt = retrieved.length
    ? `Question: ${question}\n\nContext:\n${contextBlock}`
    : `Question: ${question}\n\nContext: (no relevant context was found in the knowledge base)`;

  const sourcesPayload = retrieved.map((c) => ({
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    chunkIndex: c.chunkIndex,
    text: c.text,
    score: c.score,
  }));

  try {
    // 3. Generate the answer from the LLM, grounded on retrieved context.
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const answer =
      completion.choices[0]?.message?.content?.trim() ??
      "I was not able to generate an answer.";

    // 4. Return the answer plus the sources we actually used.
    res.json({ answer, sources: sourcesPayload });
  } catch (err) {
    req.log.info({ err }, "Ask: AI unavailable, returning RAG-only fallback");

    let answer: string;
    if (retrieved.length > 0) {
      const excerpts = retrieved
        .slice(0, 3)
        .map(
          (c, i) =>
            `**[${i + 1}] ${c.documentTitle}**\n${c.text.slice(0, 500)}`,
        )
        .join("\n\n");
      answer =
        `Here is what I found in the knowledge base that may help:\n\n${excerpts}\n\n` +
        `_For a more detailed answer, add relevant grant documents to the knowledge base or contact program staff._`;
    } else {
      answer =
        "I don't have any relevant documents in the knowledge base to answer that question. " +
        "Try uploading grant guidelines or program documents so I can give you a grounded answer.";
    }

    res.json({ answer, sources: sourcesPayload });
  }
});

export default router;
