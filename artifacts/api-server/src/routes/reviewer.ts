/**
 * Reviewer routes — staff-facing endpoints for the GAMS reviewer workflow.
 *
 * Routes:
 *   GET  /api/reviewer/applications              → list all non-draft applications
 *   GET  /api/reviewer/applications/:id          → get one application (no session filter)
 *   POST /api/reviewer/applications/:id/decide   → approve / reject / conditions / send back
 *   POST /api/reviewer/applications/:id/request-info → send an in-app info request to applicant
 */

import { Router } from "express";
import { eq, ne } from "drizzle-orm";
import { db, grantApplicationsTable, notificationsTable } from "@workspace/db";

const router: Router = Router();

// ─── List all reviewable applications ─────────────────────────────────────

router.get("/applications", async (req, res) => {
  try {
    const apps = await db
      .select()
      .from(grantApplicationsTable)
      .where(ne(grantApplicationsTable.applicationStatus, "draft"))
      .orderBy(grantApplicationsTable.updatedAt);

    res.json(apps);
  } catch (err) {
    req.log.error({ err }, "Reviewer list applications failed");
    res.status(500).json({ error: "Failed to load applications" });
  }
});

// ─── Get single application (no session restriction) ───────────────────────

router.get("/applications/:id", async (req, res) => {
  try {
    const [app] = await db
      .select()
      .from(grantApplicationsTable)
      .where(eq(grantApplicationsTable.id, req.params.id))
      .limit(1);

    if (!app) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    res.json(app);
  } catch (err) {
    req.log.error({ err }, "Reviewer get application failed");
    res.status(500).json({ error: "Failed to load application" });
  }
});

// ─── Reviewer decision ────────────────────────────────────────────────────
//
// body: { action: "approve" | "approve_conditions" | "reject" | "send_back", reason?: string }

router.post("/applications/:id/decide", async (req, res) => {
  const { action, reason } = req.body as { action: string; reason?: string };

  const STATUS_MAP: Record<string, string> = {
    approve: "approved",
    approve_conditions: "approved_with_conditions",
    reject: "rejected",
    send_back: "revision_required",
  };

  const nextStatus = STATUS_MAP[action];
  if (!nextStatus) {
    res.status(400).json({ error: "Invalid action" });
    return;
  }

  try {
    // Fetch app first so we have the sessionId for the notification
    const [existing] = await db
      .select()
      .from(grantApplicationsTable)
      .where(eq(grantApplicationsTable.id, req.params.id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    const [app] = await db
      .update(grantApplicationsTable)
      .set({ applicationStatus: nextStatus, updatedAt: new Date() })
      .where(eq(grantApplicationsTable.id, req.params.id))
      .returning();

    // Compose notification message
    const MESSAGES: Record<string, string> = {
      approved: `Your application for "${existing.grantTitle}" has been approved! Congratulations.`,
      approved_with_conditions: `Your application for "${existing.grantTitle}" has been approved with conditions. Please check the details and submit any required documents.`,
      rejected: `Your application for "${existing.grantTitle}" was not selected at this time.${reason ? " Reason: " + reason : ""}`,
      revision_required: `Your application for "${existing.grantTitle}" has been sent back for revisions. Please review and resubmit.${reason ? " Notes: " + reason : ""}`,
    };

    await db.insert(notificationsTable).values({
      targetSessionId: existing.sessionId,
      applicationId: existing.id as unknown as string,
      message: MESSAGES[nextStatus] ?? "Your application status has been updated.",
      type: action === "reject" || action === "send_back" ? "decision" : "decision",
      metadata: { action, reason },
    });

    res.json(app);
  } catch (err) {
    req.log.error({ err }, "Reviewer decide failed");
    res.status(500).json({ error: "Decision failed" });
  }
});

// ─── Request more information ─────────────────────────────────────────────
//
// body: { message: string, field?: string }

router.post("/applications/:id/request-info", async (req, res) => {
  const { message, field } = req.body as { message: string; field?: string };

  if (!message?.trim()) {
    res.status(400).json({ error: "Message is required" });
    return;
  }

  try {
    const [existing] = await db
      .select()
      .from(grantApplicationsTable)
      .where(eq(grantApplicationsTable.id, req.params.id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    const [notification] = await db.insert(notificationsTable).values({
      targetSessionId: existing.sessionId,
      applicationId: existing.id as unknown as string,
      message: field
        ? `Reviewer is requesting more information about "${field}": ${message}`
        : `Reviewer message: ${message}`,
      type: "request_info",
      metadata: { field, requestedBy: "reviewer" },
    }).returning();

    res.status(201).json(notification);
  } catch (err) {
    req.log.error({ err }, "Reviewer request-info failed");
    res.status(500).json({ error: "Failed to send request" });
  }
});

export default router;
