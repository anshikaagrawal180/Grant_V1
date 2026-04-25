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

// ─── AI Pre-Scoring ───────────────────────────────────────────────────────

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

  const formData = (app.formData ?? {}) as Record<string, string>;

  // Build section text for scoring
  const sectionTexts = SCORE_SECTIONS.map((key) => ({
    key,
    label: SECTION_LABELS[key],
    content: (formData[key] ?? "").trim(),
  })).filter((s) => s.content.length > 0);

  if (sectionTexts.length === 0) {
    res.status(400).json({ error: "No form content to score. Please fill out the application first." });
    return;
  }

  const systemPrompt = `You are an expert grant reviewer with 20 years of experience evaluating federal grant applications.
Your task is to score a grant application on behalf of the funder.

Evaluate the provided application sections and respond ONLY with a JSON object — no markdown, no commentary.

Rate each section on three dimensions (each 0-100):
- clarity: How clearly and concisely is the content written?
- feasibility: Is the approach realistic, achievable, and evidence-based?
- alignment: How well does this section align with the funder's priorities and requirements?

Respond with exactly this structure:
{
  "overallScore": <integer 0-100>,
  "grade": <"A" | "B" | "C" | "D" | "F">,
  "headline": <one sentence summarizing the overall quality>,
  "sections": [
    {
      "key": <section key>,
      "label": <section label>,
      "score": <average of clarity+feasibility+alignment, 0-100>,
      "clarity": <0-100>,
      "feasibility": <0-100>,
      "alignment": <0-100>,
      "feedback": <2-3 specific improvement sentences for this section>
    }
  ],
  "strengths": [<string>, ...],
  "areasForImprovement": [<string>, ...],
  "constructiveFeedback": <2-3 paragraphs of overall constructive feedback on how to improve the application>
}`;

  const sections = sectionTexts
    .map((s) => `## ${s.label}\n${s.content}`)
    .join("\n\n");

  const userPrompt = `Grant: ${app.grantTitle}\nAgency: ${app.agencyName}\n\nApplication sections:\n\n${sections}`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 8192,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const raw = (completion.choices[0]?.message?.content ?? "{}").trim();
    const clean = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    const feedback = JSON.parse(clean);

    // Save feedback + update status (scope to session for security)
    const [updated] = await db
      .update(grantApplicationsTable)
      .set({
        aiFeedback: feedback,
        preScore: feedback.overallScore ?? null,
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
    req.log.error({ err }, "Pre-scoring failed");
    res.status(500).json({ error: "Pre-scoring failed" });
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
    const others = Object.entries(clientFormData as Record<string, string>)
      .filter(([k, v]) => k !== section && v?.trim().length > 0)
      .map(([k, v]) => `${k}: ${v.slice(0, 150)}`)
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
      sources: retrieved.map((c) => ({
        documentId: c.documentId,
        documentTitle: c.documentTitle,
        chunkIndex: c.chunkIndex,
        text: c.text.slice(0, 300),
        score: c.score,
      })),
    });
  } catch (err) {
    req.log.error({ err }, "Advise failed");
    res.status(500).json({ error: "Failed to generate advice" });
  }
});

export default router;
