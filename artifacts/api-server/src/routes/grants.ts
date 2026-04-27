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
    label: "Wildfire Prevention Grant Program — San Gabriel & Lower LA Rivers Conservancy (RMC)",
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

/**
 * Returns the matching GrantEntry if the question clearly references exactly
 * one of the known grant programs, or null if none / multiple match.
 */
function detectGrant(question: string): GrantEntry | null {
  const matches = GRANTS.filter((g) =>
    g.keywords.some((re) => re.test(question)),
  );
  return matches.length === 1 ? matches[0]! : null;
}

/**
 * Returns true if the question appears to be asking about a specific grant
 * program's details rather than general grant-writing guidance.
 */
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

const CONTACT_INFO = GRANTS.map((g) => `- ${g.contact}`).join("\n\n");

const SYSTEM_PROMPT = `You are a knowledgeable, concise grant-application assistant. Your job is to help organizations and applicants understand grant requirements, eligibility, deadlines, and processes.

You answer questions using ONLY the context provided below. Do not invent information or draw on knowledge outside the provided context.

Formatting rules:
- Use short paragraphs or bullet points when helpful.
- Cite sources inline as [Source 1], [Source 2], etc., matching the numbered context blocks.

When the context does not contain a complete answer:
- Acknowledge clearly that you do not have that information in the knowledge base.
- Then offer the relevant contact information so the user can get a definitive answer directly from the program:

${CONTACT_INFO}`;

// ── Route handlers ────────────────────────────────────────────────────────────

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

  // 1. Detect which grant the user is asking about.
  const matchedGrant = detectGrant(question);

  // 2. If no specific grant is mentioned and the question looks program-specific,
  //    return a clarification prompt instead of guessing.
  if (!matchedGrant && isProgramSpecificQuestion(question)) {
    res.json({ answer: CLARIFICATION_ANSWER, sources: [] });
    return;
  }

  // 3. Scope the RAG search:
  //    - Identified grant → only that grant's PDF chunks
  //    - General question (no grant detected) → all documents (seed + PDFs)
  const documentIds = matchedGrant ? [matchedGrant.docId] : undefined;

  const retrieved = ragStore.search(question, 5, documentIds);

  // 4. Build a grounded prompt with numbered context chunks.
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
    // 5. Generate the answer using Gemini, grounded on retrieved context.
    const answer = await generateText(SYSTEM_PROMPT, userPrompt);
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
      const contactBlock = matchedGrant
        ? matchedGrant.contact
        : `_For more information, contact the relevant program directly:_\n\n${CONTACT_INFO}`;
      answer =
        `Here is what I found in the knowledge base:\n\n${excerpts}\n\n` +
        contactBlock;
    } else {
      const contactBlock = matchedGrant
        ? `For assistance, please reach out directly:\n\n${matchedGrant.contact}`
        : `Please reach out to the relevant program directly:\n\n${CONTACT_INFO}`;
      answer =
        `I don't have enough information to answer that question. ` +
        contactBlock;
    }

    res.json({ answer, sources: sourcesPayload });
  }
});

export default router;
