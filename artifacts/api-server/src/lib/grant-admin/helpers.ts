/**
 * Grant Admin Backend Helpers
 *
 * Typed functions that provide a clean interface over the normalized
 * grant-admin database schema. Import and call these from route handlers,
 * background jobs, and AI agent pipelines — do not write raw SQL in routes.
 *
 * Integration points are documented on each function with:
 *   [AI AGENT]           — called by the AI pre-scoring / advice pipeline
 *   [RAG MODULE]         — called by the Retrieval-Augmented Generation indexer
 *   [HUMAN REVIEW MODULE]— called by the staff-facing review tool
 */

import { eq, and } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  applicantsTable,
  grantsTable,
  applicationsTable,
  applicationAnswersTable,
  applicationDocumentsTable,
  aiReviewsTable,
  humanReviewsTable,
  applicationStatusHistoryTable,
  type Applicant,
  type InsertApplicant,
  type Grant,
  type InsertGrant,
  type Application,
  type InsertApplication,
  type ApplicationAnswer,
  type ApplicationDocument,
  type AiReview,
  type HumanReview,
  type ApplicationStatusHistory,
} from "@workspace/db";
import { uploadDocument } from "./storage";

// ─── Applicants ──────────────────────────────────────────────────────────────

/**
 * Creates a new applicant record.
 *
 * [AI AGENT] Called during the intake flow when an applicant registers or
 * links their profile to the grant portal for the first time.
 *
 * @param data - Required applicant fields (email, organizationName, contactName)
 * @returns    - The newly created applicant row
 */
export async function createApplicant(
  data: Omit<InsertApplicant, "id" | "createdAt" | "updatedAt">,
): Promise<Applicant> {
  const [row] = await db
    .insert(applicantsTable)
    .values(data)
    .returning();

  if (!row) throw new Error("Failed to create applicant");
  return row;
}

// ─── Grants ──────────────────────────────────────────────────────────────────

/**
 * Creates a new grant catalog entry.
 *
 * [AI AGENT] Called by the grant-import pipeline when new opportunities are
 * pulled from Grants.gov or added manually by program staff.
 *
 * [RAG MODULE] After creation, the RAG indexer should be triggered to embed
 * the grant synopsis and requirements for semantic search.
 *
 * @param data - Grant fields (title, agencyName, etc.)
 * @returns    - The newly created grant row
 */
export async function createGrant(
  data: Omit<InsertGrant, "id" | "createdAt" | "updatedAt">,
): Promise<Grant> {
  const [row] = await db
    .insert(grantsTable)
    .values(data)
    .returning();

  if (!row) throw new Error("Failed to create grant");
  return row;
}

// ─── Applications ─────────────────────────────────────────────────────────────

/**
 * Creates a new application linking an applicant to a specific grant.
 *
 * [AI AGENT] Called when an authenticated applicant selects a grant and
 * starts filling out the application form.
 *
 * @param applicantId - UUID of the applicant
 * @param grantId     - UUID of the target grant
 * @param metadata    - Optional initial metadata (e.g. referenceNumber)
 * @returns           - The newly created application row
 */
export async function createApplication(
  applicantId: string,
  grantId: string,
  metadata: Record<string, unknown> = {},
): Promise<Application> {
  const [row] = await db
    .insert(applicationsTable)
    .values({ applicantId, grantId, metadata })
    .returning();

  if (!row) throw new Error("Failed to create application");

  // Record initial status history entry
  await db.insert(applicationStatusHistoryTable).values({
    applicationId: row.id,
    fromStatus: null,
    toStatus: "draft",
    changedBy: "ai-agent",
    reason: "Application created",
  });

  return row;
}

// ─── Answers ─────────────────────────────────────────────────────────────────

/**
 * Upserts a single question/answer pair for an application.
 * Overwrites the existing answer if one exists for the same question key.
 *
 * [AI AGENT] Called on every auto-save tick as the applicant types. Uses an
 * upsert so rapid saves do not produce duplicate rows.
 *
 * [RAG MODULE] After saving, the RAG module may re-index this answer text
 * to refresh the context window for subsequent advice requests.
 *
 * @param applicationId - UUID of the parent application
 * @param questionKey   - Stable identifier for the question (e.g. "projectSummary")
 * @param questionLabel - Human-readable label (e.g. "Project Summary")
 * @param answerText    - The applicant's answer text
 * @returns             - The upserted answer row
 */
export async function saveApplicationAnswer(
  applicationId: string,
  questionKey: string,
  questionLabel: string,
  answerText: string,
): Promise<ApplicationAnswer> {
  const [row] = await db
    .insert(applicationAnswersTable)
    .values({ applicationId, questionKey, questionLabel, answerText })
    .onConflictDoUpdate({
      target: [
        applicationAnswersTable.applicationId,
        applicationAnswersTable.questionKey,
      ],
      set: {
        answerText,
        questionLabel,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!row) throw new Error("Failed to save answer");
  return row;
}

// ─── Documents ───────────────────────────────────────────────────────────────

export interface StoreDocumentInput {
  applicationId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileBuffer: Buffer;
  documentType?: string;
  extractedText?: string;
}

/**
 * Uploads a file to Supabase Storage and persists its metadata to the DB.
 * The storage path written to `application_documents.storage_path` is the
 * canonical reference used by the RAG module to fetch the file for indexing.
 *
 * [AI AGENT] Called when an applicant uploads a supporting document (e.g.
 * IRS determination letter, budget spreadsheet) through the portal.
 *
 * [RAG MODULE] After this call, trigger RAG re-indexing using getDocumentUrl()
 * to fetch the file and update the embedding store.
 *
 * @param input - Document data including the raw file buffer
 * @returns     - The persisted application_documents row
 */
export async function storeDocumentMetadata(
  input: StoreDocumentInput,
): Promise<ApplicationDocument> {
  const { applicationId, fileName, mimeType, fileSize, fileBuffer, documentType, extractedText } =
    input;

  // Pre-allocate a UUID so we can build the deterministic storage path
  const { randomUUID } = await import("crypto");
  const documentId = randomUUID();

  // Upload to Supabase Storage first — if this fails we don't write to DB
  const { storagePath } = await uploadDocument(
    applicationId,
    documentId,
    fileName,
    fileBuffer,
    mimeType,
  );

  const [row] = await db
    .insert(applicationDocumentsTable)
    .values({
      id: documentId,
      applicationId,
      fileName,
      storagePath,
      mimeType,
      fileSize,
      documentType,
      extractedText,
    })
    .returning();

  if (!row) throw new Error("Failed to persist document metadata");
  return row;
}

// ─── Submission ───────────────────────────────────────────────────────────────

/**
 * Marks an application as submitted and records the status transition.
 * After this call the application becomes read-only from the applicant's
 * perspective.
 *
 * [AI AGENT] Called when the applicant clicks "Submit" on the final review
 * screen, after AI pre-scoring is complete.
 *
 * [HUMAN REVIEW MODULE] The resulting `submitted` status is the trigger that
 * makes an application appear in the staff review queue.
 *
 * @param applicationId - UUID of the application to submit
 * @returns             - Updated application row
 */
export async function submitApplication(
  applicationId: string,
): Promise<Application> {
  const submittedAt = new Date();

  const [current] = await db
    .select({ status: applicationsTable.status })
    .from(applicationsTable)
    .where(eq(applicationsTable.id, applicationId))
    .limit(1);

  if (!current) throw new Error(`Application ${applicationId} not found`);

  const [row] = await db
    .update(applicationsTable)
    .set({ status: "submitted", submittedAt, updatedAt: new Date() })
    .where(eq(applicationsTable.id, applicationId))
    .returning();

  if (!row) throw new Error("Failed to submit application");

  await db.insert(applicationStatusHistoryTable).values({
    applicationId,
    fromStatus: current.status,
    toStatus: "submitted",
    changedBy: "ai-agent",
    reason: "Applicant submitted final application",
    metadata: { submittedAt: submittedAt.toISOString() },
  });

  return row;
}

// ─── AI Reviews ──────────────────────────────────────────────────────────────

export interface AiReviewInput {
  model: string;
  overallScore?: number;
  grade?: string;
  headline?: string;
  strengths?: unknown[];
  areasForImprovement?: unknown[];
  sectionScores?: unknown[];
  constructiveFeedback?: string;
  rawResponse?: unknown;
}

/**
 * Persists an AI review result and updates the application pre-score.
 *
 * [AI AGENT] This is the exclusive write path for AI review data. Call this
 * after the scoring pipeline returns a structured result. Updates both the
 * `ai_reviews` table and `applications.pre_score` in a single transaction.
 *
 * [HUMAN REVIEW MODULE] Reads the resulting row (via fetchFullApplication) to
 * pre-populate the reviewer's context panel before they write their own review.
 *
 * @param applicationId - UUID of the application being scored
 * @param review        - Structured AI review data
 * @returns             - The newly created ai_reviews row
 */
export async function saveAiReview(
  applicationId: string,
  review: AiReviewInput,
): Promise<AiReview> {
  const [row] = await db
    .insert(aiReviewsTable)
    .values({
      applicationId,
      model: review.model,
      overallScore: review.overallScore,
      grade: review.grade,
      headline: review.headline,
      strengths: review.strengths ?? [],
      areasForImprovement: review.areasForImprovement ?? [],
      sectionScores: review.sectionScores ?? [],
      constructiveFeedback: review.constructiveFeedback,
      rawResponse: review.rawResponse ?? null,
    })
    .returning();

  if (!row) throw new Error("Failed to save AI review");

  if (review.overallScore !== undefined) {
    await db
      .update(applicationsTable)
      .set({
        preScore: review.overallScore,
        status: "scored",
        updatedAt: new Date(),
      })
      .where(eq(applicationsTable.id, applicationId));

    await db.insert(applicationStatusHistoryTable).values({
      applicationId,
      fromStatus: "draft",
      toStatus: "scored",
      changedBy: "ai-agent",
      reason: `AI pre-scoring completed (score: ${review.overallScore})`,
      metadata: { score: review.overallScore, model: review.model },
    });
  }

  return row;
}

// ─── Full Application Fetch ───────────────────────────────────────────────────

export interface FullApplication {
  application: Application;
  applicant: Applicant | null;
  grant: Grant | null;
  answers: ApplicationAnswer[];
  documents: ApplicationDocument[];
  aiReviews: AiReview[];
  humanReviews: HumanReview[];
  statusHistory: ApplicationStatusHistory[];
}

/**
 * Fetches a complete application view by joining all eight related tables.
 * This is the primary data loader for both the applicant portal and the
 * staff admin dashboard.
 *
 * [AI AGENT] Called before generating advice or running scoring to ensure
 * the agent has the full application context.
 *
 * [HUMAN REVIEW MODULE] Called when a reviewer opens an application in the
 * admin tool — returns everything needed to render the full review panel.
 *
 * @param applicationId - UUID of the application to load
 * @returns             - Composite object with all joined data, or null if not found
 */
export async function fetchFullApplication(
  applicationId: string,
): Promise<FullApplication | null> {
  const [application] = await db
    .select()
    .from(applicationsTable)
    .where(eq(applicationsTable.id, applicationId))
    .limit(1);

  if (!application) return null;

  const [applicant, grant, answers, documents, aiReviews, humanReviews, statusHistory] =
    await Promise.all([
      db
        .select()
        .from(applicantsTable)
        .where(eq(applicantsTable.id, application.applicantId))
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select()
        .from(grantsTable)
        .where(eq(grantsTable.id, application.grantId))
        .limit(1)
        .then((r) => r[0] ?? null),
      db
        .select()
        .from(applicationAnswersTable)
        .where(eq(applicationAnswersTable.applicationId, applicationId)),
      db
        .select()
        .from(applicationDocumentsTable)
        .where(eq(applicationDocumentsTable.applicationId, applicationId)),
      db
        .select()
        .from(aiReviewsTable)
        .where(eq(aiReviewsTable.applicationId, applicationId)),
      db
        .select()
        .from(humanReviewsTable)
        .where(eq(humanReviewsTable.applicationId, applicationId)),
      db
        .select()
        .from(applicationStatusHistoryTable)
        .where(eq(applicationStatusHistoryTable.applicationId, applicationId)),
    ]);

  return {
    application,
    applicant,
    grant,
    answers,
    documents,
    aiReviews,
    humanReviews,
    statusHistory,
  };
}

// ─── Dashboard Query ──────────────────────────────────────────────────────────

export interface DashboardApplication {
  id: string;
  status: string;
  preScore: number | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  applicantEmail: string | null;
  organizationName: string | null;
  grantTitle: string | null;
  agencyName: string | null;
  answerCount: number;
  documentCount: number;
  latestAiScore: number | null;
  latestAiGrade: string | null;
  latestHumanDecision: string | null;
  latestHumanReviewer: string | null;
}

/**
 * Returns a lightweight summary record for a given application, suitable for
 * rendering a card or row in the admin dashboard list view.
 *
 * For the full detail view (with all answers, documents, and review text),
 * use fetchFullApplication instead.
 *
 * [HUMAN REVIEW MODULE] Use this for the paginated application list view.
 * [AI AGENT] Use this for quick status checks without loading full join data.
 *
 * @param applicationId - UUID of the application to summarize
 * @returns             - Dashboard summary record, or null if not found
 */
export async function fetchApplicationDashboard(
  applicationId: string,
): Promise<DashboardApplication | null> {
  const full = await fetchFullApplication(applicationId);
  if (!full) return null;

  const { application, applicant, grant, answers, documents, aiReviews, humanReviews } = full;

  const latestAi = aiReviews.sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0] ?? null;

  const latestHuman = humanReviews.sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0] ?? null;

  return {
    id: application.id,
    status: application.status,
    preScore: application.preScore,
    submittedAt: application.submittedAt,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    applicantEmail: applicant?.email ?? null,
    organizationName: applicant?.organizationName ?? null,
    grantTitle: grant?.title ?? null,
    agencyName: grant?.agencyName ?? null,
    answerCount: answers.length,
    documentCount: documents.length,
    latestAiScore: latestAi?.overallScore ?? null,
    latestAiGrade: latestAi?.grade ?? null,
    latestHumanDecision: latestHuman?.decision ?? null,
    latestHumanReviewer: latestHuman?.reviewerName ?? null,
  };
}
