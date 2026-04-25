/**
 * Notifications routes — in-app inbox for applicants.
 *
 * Routes:
 *   GET   /api/notifications              → get notifications for current session
 *   GET   /api/notifications/unread-count → unread count
 *   PATCH /api/notifications/:id/read    → mark as read
 *   PATCH /api/notifications/read-all    → mark all as read
 */

import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, notificationsTable } from "@workspace/db";

const router: Router = Router();

function getSessionId(req: any): string | null {
  const sid = req.headers["x-session-id"];
  if (typeof sid !== "string" || !/^[0-9a-f-]{36}$/.test(sid)) return null;
  return sid;
}

// ─── List notifications for session ───────────────────────────────────────

router.get("/", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const notes = await db
      .select()
      .from(notificationsTable)
      .where(eq(notificationsTable.targetSessionId, sessionId))
      .orderBy(notificationsTable.createdAt);

    res.json(notes.reverse());
  } catch (err) {
    req.log.error({ err }, "List notifications failed");
    res.status(500).json({ error: "Failed to load notifications" });
  }
});

// ─── Unread count ──────────────────────────────────────────────────────────

router.get("/unread-count", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const notes = await db
      .select()
      .from(notificationsTable)
      .where(
        and(
          eq(notificationsTable.targetSessionId, sessionId),
          eq(notificationsTable.isRead, false)
        )
      );

    res.json({ count: notes.length });
  } catch (err) {
    req.log.error({ err }, "Unread count failed");
    res.status(500).json({ error: "Failed to count notifications" });
  }
});

// ─── Mark one as read ──────────────────────────────────────────────────────

router.patch("/:id/read", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    const [note] = await db
      .update(notificationsTable)
      .set({ isRead: true })
      .where(
        and(
          eq(notificationsTable.id, req.params.id),
          eq(notificationsTable.targetSessionId, sessionId)
        )
      )
      .returning();

    if (!note) {
      res.status(404).json({ error: "Notification not found" });
      return;
    }

    res.json(note);
  } catch (err) {
    req.log.error({ err }, "Mark read failed");
    res.status(500).json({ error: "Failed to update notification" });
  }
});

// ─── Mark all as read ──────────────────────────────────────────────────────

router.patch("/read-all", async (req, res) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  try {
    await db
      .update(notificationsTable)
      .set({ isRead: true })
      .where(eq(notificationsTable.targetSessionId, sessionId));

    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "Mark all read failed");
    res.status(500).json({ error: "Failed to update notifications" });
  }
});

export default router;
