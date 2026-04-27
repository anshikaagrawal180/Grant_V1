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
import { generateText } from "../lib/gemini-client";

const router: Router = Router();

function previewOf(text: string, len = 180): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length <= len ? cleaned : cleaned.slice(0, len - 1) + "\u2026";
}

const CONTACT_INFO = `
If you cannot find a complete answer, direct the user to the appropriate contact:

- **CA Arts Council — General Operating Support**
  Phone: 1-916-322-6555 | Email: genopsgrant@arts.ca.gov

- **San Gabriel & Lower LA Rivers Conservancy — Wildfire Prevention Grant**
  Phone: 1-626-815-1019 | Email: info@rmc.ca.gov

- **San José Office of Cultural Affairs — Operating Grant (OpG)**
  Contact: Ron Muriera, Arts Industry Support Director
  Phone: (408) 793-4334 | Email: ron.muriera@sanjoseca.gov
  Address: San José City Hall, 200 E. Santa Clara St., 12th Floor, San José CA 95113-1905
  Website: www.sanjoseculture.org
`.trim();

const SYSTEM_PROMPT = `You are a knowledgeable, concise grant-application assistant. Your job is to help organizations and applicants understand grant requirements, eligibility, deadlines, and processes.

You answer questions using ONLY the context provided below. Do not invent information or draw on knowledge outside the provided context.

Formatting rules:
- Use short paragraphs or bullet points when helpful.
- Cite sources inline as [Source 1], [Source 2], etc., matching the numbered context blocks.

When the context does not contain a complete answer:
- Acknowledge clearly that you do not have that information in the knowledge base.
- Then offer the relevant contact information so the user can get a definitive answer directly from the program:

${CONTACT_INFO}`;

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

  // 1. Retrieve top-K relevant chunks from the in-memory RAG store.
  const retrieved = ragStore.search(question, 5);

  // 2. Build a grounded prompt: numbered context chunks.
  const contextBlock = retrieved
    .map(
      (c, i) =>
        `[Source ${i + 1}] ${c.documentTitle} (chunk ${c.chunkIndex + 1})\n${c.text}`,
    )
    .join("\n\n");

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
    // 3. Generate the answer using Gemini, grounded on retrieved context.
    const answer = await generateText(SYSTEM_PROMPT, userPrompt);

    // 4. Return the answer plus the sources used.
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
        `_For a more detailed answer, please contact the relevant program directly:_\n\n${CONTACT_INFO}`;
    } else {
      answer =
        `I don't have enough information in the knowledge base to answer that question. ` +
        `Please reach out to the relevant program contact for assistance:\n\n${CONTACT_INFO}`;
    }

    res.json({ answer, sources: sourcesPayload });
  }
});

export default router;
