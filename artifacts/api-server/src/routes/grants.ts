import { Router } from "express";
import {
  AskGrantQuestionBody,
  UploadGrantDocumentBody,
} from "@workspace/api-zod";
import { ragStore } from "../lib/rag/store";
import { vectorStore } from "../lib/rag/vector-store";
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

// ── Grant registry ────────────────────────────────────────────────────────────

interface GrantEntry {
  docId: string;
  label: string;
  keywords: RegExp[];
  contact: string;
}

const GRANTS: GrantEntry[] = [
  {
    docId: "pdf_general_operating_support",
    label: "General Operating Support — CA Arts Council",
    keywords: [
      /general\s+operating\s+support/i,
      /ca\s+arts\s+council/i,
      /california\s+arts\s+council/i,
      /\bcac\b/i,
      /genopsgrant/i,
    ],
    contact:
      "**CA Arts Council — General Operating Support**\n" +
      "Phone: 1-916-322-6555 | Email: genopsgrant@arts.ca.gov",
  },
  {
    docId: "pdf_wildfire_prevention",
    label:
      "Wildfire Prevention Grant Program — San Gabriel & Lower LA Rivers Conservancy (RMC)",
    keywords: [
      /wildfire/i,
      /wild\s+fire/i,
      /fire\s+prevention/i,
      /\brmc\b/i,
      /san\s+gabriel\s+(mountains?|rivers?|conservancy)/i,
      /mountains?\s+conservancy/i,
      /los\s+angeles\s+rivers?\s+conservancy/i,
    ],
    contact:
      "**San Gabriel & Lower LA Rivers Conservancy — Wildfire Prevention Grant**\n" +
      "Phone: 1-626-815-1019 | Email: info@rmc.ca.gov",
  },
  {
    docId: "pdf_sj_operating_grant",
    label: "San José Office of Cultural Affairs — Operating Grant (OpG)",
    keywords: [
      /san\s+jos[eé]/i,
      /\bsj\s+opg?\b/i,
      /office\s+of\s+cultural\s+affairs/i,
      /\boca\b.*grant/i,
      /sanjoseca\.gov/i,
      /ron\s+muriera/i,
    ],
    contact:
      "**San José Office of Cultural Affairs — Operating Grant (OpG)**\n" +
      "Contact: Ron Muriera, Arts Industry Support Director\n" +
      "Phone: (408) 793-4334 | Email: ron.muriera@sanjoseca.gov\n" +
      "Address: San José City Hall, 200 E. Santa Clara St., 12th Floor, San José CA 95113-1905\n" +
      "Website: www.sanjoseculture.org",
  },
];

const ALL_CONTACT_INFO = GRANTS.map((g) => `- ${g.contact}`).join("\n\n");

function detectGrant(question: string): GrantEntry | null {
  const matches = GRANTS.filter((g) =>
    g.keywords.some((re) => re.test(question)),
  );
  return matches.length === 1 ? matches[0]! : null;
}

function isProgramSpecificQuestion(question: string): boolean {
  return /\b(deadline|due date|apply|application|eligible|eligibility|funding amount|how much|award amount|period of performance|match|matching|contact|who can apply|requirements|restrictions|priorities|submit|portal\s+id|open|close|start date|end date|cycle)\b/i.test(
    question,
  );
}

const CLARIFICATION_ANSWER =
  `I have detailed information on the following grant programs:\n\n` +
  GRANTS.map((g, i) => `${i + 1}. **${g.label}**`).join("\n") +
  `\n\nWhich grant are you asking about? Once you let me know, I'll pull the relevant details directly from that program's guidelines.\n\n` +
  `_If your question is about general grant writing (eligibility concepts, budget templates, SMART objectives, etc.), just ask and I'll answer from our general knowledge base._`;

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a precise, concise grant-application assistant. Your only knowledge source is the retrieved context chunks provided below — you must never draw on general training knowledge to answer a question.

Rules:
1. Answer ONLY from the provided context. If the answer is not in the context, say so clearly.
2. Cite every factual claim inline as [Source N], matching the numbered context block.
3. Use bullet points or short paragraphs for clarity.
4. Never invent amounts, dates, requirements, or contacts.
5. If the context is insufficient, end with the relevant contact information so the user can get a definitive answer.`;

// ── Route handlers ────────────────────────────────────────────────────────────

router.get("/documents", (_req, res) => {
  const vDocs = vectorStore.listDocuments().map((d) => ({
    id: d.id,
    title: d.title,
    chunkCount: d.chunkCount,
    createdAt: d.createdAt,
    source: "vector-store",
  }));
  const rDocs = ragStore.listDocuments().map((d) => ({
    id: d.id,
    title: d.title,
    chunkCount: ragStore.documentChunkCount(d.id),
    charCount: d.text.length,
    createdAt: d.createdAt,
    preview: previewOf(d.text),
    source: "tfidf-store",
  }));
  res.json([...vDocs, ...rDocs]);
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
    vectorStore: {
      documentCount: vectorStore.listDocuments().length,
      chunkCount: vectorStore.totalChunks(),
    },
    ragStore: {
      documentCount: ragStore.listDocuments().length,
      chunkCount: ragStore.totalChunks(),
      topicCount: getSeedTopics().length,
    },
    topics: getSeedTopics(),
  });
});

router.get("/suggested-questions", (_req, res) => {
  res.json(SUGGESTED_QUESTIONS);
});

// ── Debug: inspect chunks for a document ─────────────────────────────────────

router.get("/debug/chunks/:docId", (req, res) => {
  const { docId } = req.params;
  const chunks = vectorStore.getChunks(docId);
  const coverage = vectorStore.embeddingCoverage(docId);
  res.json({ docId, coverage, chunks });
});

// ── Debug: dry-run retrieval without LLM ─────────────────────────────────────

router.post("/debug/retrieve", async (req, res) => {
  const { question, grantId } = req.body as { question?: string; grantId?: string };
  if (!question) {
    res.status(400).json({ error: "question required" });
    return;
  }
  const documentIds = grantId ? [grantId] : undefined;
  const chunks = await vectorStore.search(question, 5, { documentIds });
  res.json({
    question,
    documentIds,
    chunks: chunks.map((c) => ({
      documentTitle: c.documentTitle,
      chunkIndex: c.chunkIndex,
      sectionHint: c.sectionHint,
      score: c.score,
      scoreType: c.scoreType,
      textPreview: c.text.slice(0, 200),
    })),
  });
});

// ── Main /ask handler ─────────────────────────────────────────────────────────

router.post("/ask", async (req, res) => {
  const parsed = AskGrantQuestionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }
  const { question } = parsed.data;

  // 1. Detect which grant the user is asking about.
  const matchedGrant = detectGrant(question);

  // 2. If no specific grant is mentioned and the question looks program-specific,
  //    return a clarification prompt instead of guessing.
  if (!matchedGrant && isProgramSpecificQuestion(question)) {
    res.json({ answer: CLARIFICATION_ANSWER, sources: [] });
    return;
  }

  // 3. Retrieve relevant chunks:
  //    - Named grant → vector store (PDF) scoped to that document
  //    - General question → fallback to seed knowledge (TF-IDF store)
  let sourcesPayload: Array<{
    documentId: string;
    documentTitle: string;
    chunkIndex: number;
    text: string;
    score: number;
    sectionHint?: string;
    scoreType?: string;
  }>;

  let retrieved;

  if (matchedGrant) {
    retrieved = await vectorStore.search(question, 5, {
      documentIds: [matchedGrant.docId],
      minScore: 0.05,
    });
    sourcesPayload = retrieved.map((c) => ({
      documentId: c.documentId,
      documentTitle: c.documentTitle,
      chunkIndex: c.chunkIndex,
      text: c.text,
      score: c.score,
      sectionHint: c.sectionHint,
      scoreType: c.scoreType,
    }));
  } else {
    // General knowledge query → use legacy TF-IDF store (seed docs)
    const tfRetrieved = ragStore.search(question, 5);
    sourcesPayload = tfRetrieved.map((c) => ({
      documentId: c.documentId,
      documentTitle: c.documentTitle,
      chunkIndex: c.chunkIndex,
      text: c.text,
      score: c.score,
    }));
    retrieved = tfRetrieved;
  }

  // 4. Build the grounded context prompt.
  const contextBlock = sourcesPayload
    .map(
      (c, i) =>
        `[Source ${i + 1}] ${c.documentTitle}${
          c.sectionHint ? ` — ${c.sectionHint}` : ""
        } (chunk ${c.chunkIndex + 1})\n${c.text}`,
    )
    .join("\n\n");

  // 5. Decide response path.
  if (sourcesPayload.length === 0) {
    const contactBlock = matchedGrant
      ? `For assistance, please contact the program directly:\n\n${matchedGrant.contact}`
      : `Please reach out to the relevant program directly:\n\n${ALL_CONTACT_INFO}`;

    res.json({
      answer: `I could not find a reliable answer in the knowledge base for that question.\n\n${contactBlock}`,
      sources: [],
    });
    return;
  }

  const userPrompt = `Question: ${question}\n\nContext:\n${contextBlock}`;

  try {
    // 6. Generate the answer using Gemini, grounded on retrieved context.
    const answer = await generateText(SYSTEM_PROMPT, userPrompt);
    res.json({ answer, sources: sourcesPayload });
  } catch (err) {
    req.log.info({ err }, "Ask: AI unavailable — returning formatted RAG fallback");

    // Fallback: return the most relevant chunks as a readable answer
    const excerpts = sourcesPayload
      .slice(0, 3)
      .map(
        (c, i) =>
          `**[${i + 1}] ${c.documentTitle}${c.sectionHint ? ` — ${c.sectionHint}` : ""}**\n${c.text.slice(0, 600)}`,
      )
      .join("\n\n---\n\n");

    const contactNote = matchedGrant
      ? `\n\n_For questions not covered above, contact the program directly:_\n\n${matchedGrant.contact}`
      : `\n\n_For a more detailed answer, contact the relevant program:_\n\n${ALL_CONTACT_INFO}`;

    res.json({
      answer: `Here is the most relevant information I found:\n\n${excerpts}${contactNote}`,
      sources: sourcesPayload,
    });
  }
});

export default router;
