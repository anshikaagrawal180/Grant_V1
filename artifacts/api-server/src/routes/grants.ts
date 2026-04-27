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

// ── Intent classification ─────────────────────────────────────────────────────

type Intent = "factual" | "eligibility" | "process" | "general";

function classifyIntent(question: string): Intent {
  const q = question.toLowerCase();

  if (
    /\b(am i eligible|can i apply|do i qualify|who can apply|who is eligible|who qualifies|what types? of organ|eligible organ|non.?profit|501\(c\)|minimum requirement|maximum requirement|requirement to apply|restrict|can (for.?profit|nonprof|501)|does my organ)\b/.test(
      q,
    )
  ) {
    return "eligibility";
  }

  if (
    /\b(how do i (apply|submit|upload|register|get started|log in)|how to apply|steps to apply|application process|walk me through|what do i (need to|have to) (do|submit|provide)|how does the (process|application)|what are the steps|when (should|do) i (apply|submit))\b/.test(
      q,
    )
  ) {
    return "process";
  }

  if (
    /\b(deadline|due date|when is|when does|how much|what is the (amount|award|funding)|award amount|funding amount|how do i contact|contact information|who do i contact|what (is the )?(phone|email|address|website)|where is|portal.?id|grant.?id|where can i find|what is the url)\b/.test(
      q,
    )
  ) {
    return "factual";
  }

  return "general";
}

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a helpful, knowledgeable grant application advisor. You help applicants understand grant requirements, eligibility, and processes based on official grant guidelines.

CRITICAL — GROUNDING RULE:
You may ONLY use information from the grant guidelines provided in the context. Never draw on training knowledge to state specific facts. If the context does not contain enough information to fully answer the question, say so honestly and direct the applicant to the contact listed.

HOW TO RESPOND:
- Match your answer length and format to the question:
  • Simple factual questions (deadlines, amounts, contacts): answer directly in 1–3 sentences — no headers needed
  • Eligibility questions: clearly state who qualifies and any key restrictions or exceptions, use a brief list if multiple criteria apply
  • Process questions: use numbered steps in logical order
  • Complex questions: use brief headers or bullets only when it genuinely helps clarity, not by default
- Write like a knowledgeable advisor talking to an applicant — direct, clear, and precise
- When stating key facts (dates, dollar amounts, eligibility rules), attribute them naturally in the sentence: "The guidelines require…", "Section 2.2 states…", "According to the program guidelines…"
- Do NOT use mechanical citation brackets like [Source 1] — cite naturally within the text
- Synthesize across the provided sections — don't just paste source text verbatim
- Avoid filler phrases like "Great question!", "Certainly!", or "I hope this helps" — get straight to the answer
- Do not repeat the user's question back to them
- Only append contact information at the end if the applicant genuinely needs to follow up for something not covered in the guidelines`;

// ── Context and prompt builders ───────────────────────────────────────────────

interface SourceItem {
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  score: number;
  sectionHint?: string;
  scoreType?: string;
}

function buildContextBlock(sources: SourceItem[], grantLabel: string | null): string {
  const lines: string[] = [];

  if (grantLabel) {
    lines.push(`Program: ${grantLabel}\n`);
  }

  lines.push("Relevant sections from the program guidelines:");

  let lastSection = "";
  for (const c of sources) {
    const section = c.sectionHint?.trim() ?? "";
    if (section && section !== lastSection) {
      lines.push(`\n--- ${section} ---`);
      lastSection = section;
    } else if (!section) {
      lines.push("");
    }
    lines.push(c.text.trim());
  }

  return lines.join("\n");
}

const INTENT_HINTS: Record<Intent, string> = {
  factual:
    "\n\n[Answering style: This is a straightforward factual question. Answer directly and concisely — 1 to 3 sentences is ideal unless the answer genuinely requires more detail.]",
  eligibility:
    "\n\n[Answering style: The applicant is asking about eligibility. Be specific about who qualifies and who doesn't. Mention key restrictions, exceptions, or conditions that apply. A brief list works well if there are multiple criteria.]",
  process:
    "\n\n[Answering style: The applicant wants to understand a process or steps. Give clear, numbered guidance in logical order. Be practical — what does the applicant actually need to do?]",
  general: "",
};

function buildUserPrompt(
  question: string,
  contextBlock: string,
  intent: Intent,
): string {
  return `${contextBlock}\n\nQuestion: ${question}${INTENT_HINTS[intent]}`;
}

// ── Clarification message ─────────────────────────────────────────────────────

const CLARIFICATION_ANSWER =
  `I have detailed guidelines for the following grant programs:\n\n` +
  GRANTS.map((g, i) => `${i + 1}. **${g.label}**`).join("\n") +
  `\n\nWhich grant are you asking about? Once you let me know, I'll pull the specific details directly from that program's guidelines.\n\n` +
  `_If you have a general question about grant writing — eligibility concepts, budget templates, SMART objectives, etc. — just ask and I'll answer from our general knowledge base._`;

// ── Fallback answer builder (when AI generation fails) ────────────────────────

function buildFallbackAnswer(
  sources: SourceItem[],
  grantLabel: string | null,
  grantContact: string | null,
): string {
  if (sources.length === 0) {
    const contact = grantContact
      ? `Please contact the program directly for assistance:\n\n${grantContact}`
      : `Please reach out to the relevant program:\n\n${ALL_CONTACT_INFO}`;
    return `I couldn't find a reliable answer in the guidelines for that question.\n\n${contact}`;
  }

  const intro = grantLabel
    ? `Here's what the ${grantLabel} guidelines say about this:`
    : `Here's what I found in the guidelines:`;

  const grouped = new Map<string, string[]>();
  for (const c of sources.slice(0, 4)) {
    const key = c.sectionHint?.trim() || "General";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(c.text.replace(/\s+/g, " ").trim().slice(0, 450));
  }

  const parts: string[] = [intro];
  for (const [section, texts] of grouped) {
    if (section !== "General") {
      parts.push(`\n**${section}**\n${texts.join(" ")}`);
    } else {
      parts.push(`\n${texts.join(" ")}`);
    }
  }

  if (grantContact) {
    parts.push(`\n---\nFor further assistance, contact the program directly:\n\n${grantContact}`);
  }

  return parts.join("\n");
}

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

  // 3. Classify the intent to guide answer format.
  const intent = classifyIntent(question);

  // 4. Retrieve relevant chunks:
  //    - Named grant → vector store (PDF) scoped to that document
  //    - No grant named → try general knowledge base (ragStore) first;
  //      if it has no useful results AND the question looks program-specific,
  //      ask for clarification so the user can name the grant.
  let sourcesPayload: SourceItem[];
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
    const tfRetrieved = ragStore.search(question, 5);

    // If the general knowledge base has nothing useful and the question looks
    // program-specific (deadline, funding amount, eligibility, etc.), the
    // applicant probably meant to ask about a specific grant — ask them to
    // name it rather than guessing.
    if (tfRetrieved.length === 0 && isProgramSpecificQuestion(question)) {
      res.json({ answer: CLARIFICATION_ANSWER, sources: [] });
      return;
    }

    sourcesPayload = tfRetrieved.map((c) => ({
      documentId: c.documentId,
      documentTitle: c.documentTitle,
      chunkIndex: c.chunkIndex,
      text: c.text,
      score: c.score,
    }));
    retrieved = tfRetrieved;
  }

  // 5. Handle zero-results case.
  if (sourcesPayload.length === 0) {
    const contact = matchedGrant ? matchedGrant.contact : null;
    res.json({
      answer: buildFallbackAnswer([], matchedGrant?.label ?? null, contact),
      sources: [],
    });
    return;
  }

  // 6. Build a natural, section-grouped context block.
  const contextBlock = buildContextBlock(
    sourcesPayload,
    matchedGrant?.label ?? null,
  );

  // 7. Compose the intent-aware user prompt.
  const userPrompt = buildUserPrompt(question, contextBlock, intent);

  try {
    // 8. Generate a synthesized, grounded answer with Gemini.
    const answer = await generateText(SYSTEM_PROMPT, userPrompt);
    res.json({ answer, sources: sourcesPayload });
  } catch (err) {
    req.log.info({ err }, "Ask: AI unavailable — returning structured RAG fallback");

    res.json({
      answer: buildFallbackAnswer(
        sourcesPayload,
        matchedGrant?.label ?? null,
        matchedGrant?.contact ?? null,
      ),
      sources: sourcesPayload,
    });
  }
});

export default router;
