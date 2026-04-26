/**
 * Grant Application Portal — persistent application CRUD + AI pre-scoring
 *
 * Session-based ownership: client sends X-Session-ID header (UUID).
 *
 * Routes:
 *   GET    /api/applications                           → list session's applications
 *   POST   /api/applications                           → create new application
 *   GET    /api/applications/:id                       → get single application
 *   PATCH  /api/applications/:id/form                  → auto-save form data (debounce-friendly)
 *   POST   /api/applications/:id/score                 → run AI pre-scoring
 *   POST   /api/applications/:id/submit                → final submission (locks)
 *   DELETE /api/applications/:id                       → delete (draft only)
 *   POST   /api/applications/:id/documents             → upload supporting document
 *   GET    /api/applications/:id/documents             → list uploaded documents
 *   DELETE /api/applications/:id/documents/:docId      → delete document (draft only)
 */

import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, grantApplicationsTable } from "@workspace/db";
import { openai } from "../lib/openai-client";
import { ragStore } from "../lib/rag/store";
import documentsRouter from "./documents";
// [EVALUATION] Rule-based evaluation engine — runs without OpenAI
import { evaluateApplication } from "../lib/evaluate-application";

const router: Router = Router();

// Document upload sub-routes: POST/GET/DELETE /api/applications/:id/documents
router.use("/:id/documents", documentsRouter);

// Extract and validate session ID from header
function getSessionId(req: any): string | null {
  const sid = req.headers["x-session-id"];
  if (typeof sid !== "string" || !/^[0-9a-f-]{36}$/.test(sid)) return null;
  return sid;
}

// ─── List ─────────────────────────────────────────────────────────────────

router.get("/", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const apps = await db
      .select()
      .from(grantApplicationsTable)
      .where(eq(grantApplicationsTable.sessionId, sessionId))
      .orderBy(grantApplicationsTable.updatedAt);

    res.json(apps);
  } catch (err) {
    req.log.error({ err }, "List applications failed");
    res.status(500).json({ error: "Failed to load applications" });
  }
});

// ─── Get one ──────────────────────────────────────────────────────────────

router.get("/:id", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const [app] = await db
      .select()
      .from(grantApplicationsTable)
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId)
        )
      )
      .limit(1);

    if (!app) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    res.json(app);
  } catch (err) {
    req.log.error({ err }, "Get application failed");
    res.status(500).json({ error: "Failed to load application" });
  }
});

// ─── Create ───────────────────────────────────────────────────────────────

router.post("/", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  const { grantId, grantTitle, agencyName } = req.body;
  if (!grantId || !grantTitle) {
    res.status(400).json({ error: "grantId and grantTitle required" });
    return;
  }

  try {
    // Check if application already exists for this grant+session
    const [existing] = await db
      .select()
      .from(grantApplicationsTable)
      .where(
        and(
          eq(grantApplicationsTable.sessionId, sessionId),
          eq(grantApplicationsTable.grantId, grantId)
        )
      )
      .limit(1);

    if (existing) {
      res.json(existing);
      return;
    }

    const [app] = await db
      .insert(grantApplicationsTable)
      .values({
        sessionId,
        grantId,
        grantTitle,
        agencyName: agencyName ?? "",
        formData: {},
        applicationStatus: "draft",
      })
      .returning();

    res.status(201).json(app);
  } catch (err) {
    req.log.error({ err }, "Create application failed");
    res.status(500).json({ error: "Failed to create application" });
  }
});

// ─── Auto-save form data ──────────────────────────────────────────────────

router.patch("/:id/form", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  const { formData } = req.body;
  if (!formData || typeof formData !== "object") {
    res.status(400).json({ error: "formData object required" });
    return;
  }

  try {
    const [app] = await db
      .update(grantApplicationsTable)
      .set({
        formData,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId),
          eq(grantApplicationsTable.applicationStatus, "draft")
        )
      )
      .returning();

    if (!app) {
      res.status(404).json({ error: "Application not found or is not editable" });
      return;
    }

    res.json({ saved: true, updatedAt: app.updatedAt });
  } catch (err) {
    req.log.error({ err }, "Auto-save failed");
    res.status(500).json({ error: "Auto-save failed" });
  }
});

// ─── Pre-Scoring ─────────────────────────────────────────────────────────
//
// [EVALUATION] This route runs the rule-based evaluateApplication() engine
// from lib/evaluate-application.ts. The evaluation runs entirely on form
// data — no OpenAI call is required. The result is stored in aiFeedback
// and displayed in the Pre-Score Report tab.
//
// If OpenAI credentials are configured, the route also attempts to generate
// per-section written feedback as an optional enhancement stored in
// aiFeedback.sections. The applicant-facing output (status, looksComplete,
// stillMissing, etc.) always comes from the rule-based engine.

const SCORE_SECTIONS = [
  "projectSummary",
  "needStatement",
  "goals",
  "methods",
  "targetPopulation",
  "evaluationPlan",
  "budgetOverview",
  "orgBackground",
];

const SECTION_LABELS: Record<string, string> = {
  projectSummary: "Project Summary",
  needStatement: "Statement of Need",
  goals: "Goals & Objectives",
  methods: "Methods & Activities",
  targetPopulation: "Target Population",
  evaluationPlan: "Evaluation Plan",
  budgetOverview: "Budget Overview",
  orgBackground: "Organizational Background",
};

router.post("/:id/score", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  // Load application
  let app;
  try {
    const [found] = await db
      .select()
      .from(grantApplicationsTable)
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId)
        )
      )
      .limit(1);

    if (!found) {
      res.status(404).json({ error: "Application not found" });
      return;
    }
    app = found;
  } catch (err) {
    req.log.error({ err }, "Load app for scoring failed");
    res.status(500).json({ error: "Failed to load application" });
    return;
  }

  const formData = (app.formData ?? {}) as Record<string, unknown>;

  // Require at least one text field to be filled
  const hasContent = SCORE_SECTIONS.some(
    (key) => typeof formData[key] === "string" && (formData[key] as string).trim().length > 0
  );
  if (!hasContent) {
    res.status(400).json({ error: "No form content to evaluate. Please fill out the application first." });
    return;
  }

  // [EVALUATION] Run the rule-based evaluation — always works, no AI needed
  const evaluation = evaluateApplication(formData, app.grantId, app.grantTitle);

  // Build the aiFeedback payload from the evaluation result.
  // Internal scores (_internal) are stored but not rendered in the UI.
  const feedback: Record<string, unknown> = {
    // Applicant-facing evaluation outputs
    status: evaluation.status,
    looksComplete: evaluation.looksComplete,
    stillMissing: evaluation.stillMissing,
    needsClarification: evaluation.needsClarification,
    eligibilityNotes: evaluation.eligibilityNotes,
    recommendedNextSteps: evaluation.recommendedNextSteps,
    // Internal scores (not displayed to applicant)
    _internal: evaluation._internal,
    evaluatedAt: new Date().toISOString(),
  };

  // Optionally attempt OpenAI for per-section written feedback.
  // If OpenAI is not configured, this is silently skipped.
  try {
    const sectionTexts = SCORE_SECTIONS.map((key) => ({
      key,
      label: SECTION_LABELS[key],
      content: (typeof formData[key] === "string" ? (formData[key] as string) : "").trim(),
    })).filter((s) => s.content.length > 0);

    if (sectionTexts.length > 0) {
      const systemPrompt = `You are an expert grant reviewer. For each application section provided, write 1-2 sentences of specific, actionable improvement advice. Respond ONLY with a JSON array — no markdown, no extra keys. Each item: {"key": "<sectionKey>", "feedback": "<advice>"}`;
      const userPrompt = `Grant: ${app.grantTitle}\n\n${sectionTexts.map(s => `## ${s.label}\n${s.content}`).join("\n\n")}`;

      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        max_tokens: 1200,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

      const raw = (completion.choices[0]?.message?.content ?? "[]").trim();
      const clean = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
      const sectionFeedback = JSON.parse(clean);
      if (Array.isArray(sectionFeedback)) {
        feedback.sections = sectionFeedback;
      }
    }
  } catch {
    // OpenAI not available — evaluation result is still complete without it
    req.log.info("OpenAI section feedback skipped (credentials not configured or call failed)");
  }

  // Save evaluation result + update status
  try {
    const [updated] = await db
      .update(grantApplicationsTable)
      .set({
        aiFeedback: feedback,
        preScore: evaluation._internal.completionScore,
        applicationStatus: "scored",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId)
        )
      )
      .returning();

    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Save scoring result failed");
    res.status(500).json({ error: "Failed to save evaluation result" });
  }
});

// ─── Final Submission ─────────────────────────────────────────────────────

router.post("/:id/submit", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const [app] = await db
      .update(grantApplicationsTable)
      .set({
        applicationStatus: "submitted",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId)
        )
      )
      .returning();

    if (!app) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    res.json(app);
  } catch (err) {
    req.log.error({ err }, "Final submission failed");
    res.status(500).json({ error: "Final submission failed" });
  }
});

// ─── Delete (draft only) ─────────────────────────────────────────────────

router.delete("/:id", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const [app] = await db
      .delete(grantApplicationsTable)
      .where(
        and(
          eq(grantApplicationsTable.id, req.params.id),
          eq(grantApplicationsTable.sessionId, sessionId),
          eq(grantApplicationsTable.applicationStatus, "draft")
        )
      )
      .returning();

    if (!app) {
      res.status(404).json({ error: "Application not found or cannot be deleted" });
      return;
    }

    res.json({ deleted: true });
  } catch (err) {
    req.log.error({ err }, "Delete application failed");
    res.status(500).json({ error: "Delete failed" });
  }
});

// ─── Contextual AI advisor (RAG-grounded) ─────────────────────────────────

router.post("/:id/advise", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  const {
    section,
    question,
    formData: clientFormData,
    grantSynopsis,
    grantTitle,
  } = req.body;

  // 1. Build a rich search query that incorporates grant + section context.
  const searchQuery = [question, section, grantTitle]
    .filter(Boolean)
    .join(" ");

  const retrieved = ragStore.search(searchQuery, 5);

  // 2. Build the numbered context block from retrieved chunks.
  const contextBlock = retrieved.length
    ? retrieved
        .map(
          (c, i) =>
            `[Source ${i + 1}] ${c.documentTitle}\n${c.text}`,
        )
        .join("\n\n")
    : "(No relevant source material was found in the knowledge base.)";

  // 3. Build applicant form context to help ground the answer.
  const formContextParts: string[] = [];
  if (grantSynopsis)
    formContextParts.push(
      `Grant requirements:\n${grantSynopsis.slice(0, 800)}`,
    );
  if (section && clientFormData?.[section]) {
    formContextParts.push(
      `Current section (${section}):\n${(clientFormData[section] as string).slice(0, 1200)}`,
    );
  }
  if (clientFormData) {
    const others = Object.entries(clientFormData as Record<string, unknown>)
      .filter(([k, v]) => k !== section && typeof v === "string" && v.trim().length > 0)
      .map(([k, v]) => `${k}: ${(v as string).slice(0, 150)}`)
      .join("\n");
    if (others) formContextParts.push(`Other form sections:\n${others}`);
  }

  const systemPrompt = `You are an applicant support assistant for a city grant application portal.
Your role is to answer applicant questions about the specific grant application they are completing.

You MUST answer using ONLY the retrieved source material provided in the KNOWLEDGE SOURCES section.
Do not invent or assume eligibility criteria, deadlines, required documents, or reporting requirements.
If the answer is not clearly supported by the retrieved content, respond exactly with:
"I could not find a reliable answer to that in the official application materials. You may want to review the program guidelines or contact program staff."
Cite sources inline as [Source 1], [Source 2], etc., matching the numbered context blocks.
Use plain language. Be concise and practical. Reference the applicant's actual form content when relevant.
Do not make final eligibility determinations or legal conclusions.`;

  const userPrompt = `KNOWLEDGE SOURCES:
${contextBlock}

APPLICANT CONTEXT:
${formContextParts.join("\n\n") || "(No form data provided yet.)"}

QUESTION:
${question || `Please review my current "${section ?? "application"}" section and give me specific, actionable advice grounded in the official application materials.`}`;

  const sourcesPayload = retrieved.map((c) => ({
    documentId: c.documentId,
    documentTitle: c.documentTitle,
    chunkIndex: c.chunkIndex,
    text: c.text.slice(0, 300),
    score: c.score,
  }));

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 1024,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    res.json({
      advice: completion.choices[0]?.message?.content?.trim() ?? "",
      sources: sourcesPayload,
    });
  } catch (err) {
    req.log.info({ err }, "Advise: AI unavailable, returning RAG-only fallback");

    let fallback: string;
    if (retrieved.length > 0) {
      const excerpts = retrieved
        .slice(0, 3)
        .map((c, i) => `**[${i + 1}] ${c.documentTitle}**\n${c.text.slice(0, 400)}`)
        .join("\n\n");
      fallback =
        `Here is what I found in the official application materials that may help answer your question:\n\n${excerpts}\n\n` +
        `_If you need a more specific answer, please review the program guidelines or contact program staff._`;
    } else {
      fallback =
        "I could not find relevant information in the uploaded application materials for your question. " +
        "Please review the program guidelines or contact program staff directly.";
    }

    res.json({ advice: fallback, sources: sourcesPayload });
  }
});

export default router;
