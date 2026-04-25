/**
 * Application Document Upload Routes
 *
 * Allows portal applicants to attach supporting files (IRS letters, budgets,
 * etc.) to session-based grant applications. Files are stored in Supabase
 * Storage and metadata is persisted to grant_application_documents.
 *
 * WHY TWO DOCUMENT TABLES?
 * The codebase has two parallel application schemas:
 *   1. grant_applications — session-keyed, used by the public-facing portal (this file).
 *   2. applications — normalized schema used by the AI agent / admin pipeline.
 * Each has its own document metadata table with the appropriate FK:
 *   - grant_application_documents → grant_applications.id  (this route)
 *   - application_documents       → applications.id        (helpers.ts / storeDocumentMetadata)
 * Do not mix the two; using storeDocumentMetadata here would cause FK violations.
 *
 * Session-based ownership: client sends X-Session-ID header (UUID).
 *
 * Routes (mounted under /api/applications):
 *   POST   /api/applications/:id/documents           — upload a file
 *   GET    /api/applications/:id/documents           — list documents with signed URLs
 *   DELETE /api/applications/:id/documents/:docId    — delete (draft only)
 */

import { randomUUID } from "crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer, { MulterError } from "multer";
import { eq, and } from "drizzle-orm";
import {
  db,
  grantApplicationsTable,
  grantApplicationDocumentsTable,
} from "@workspace/db";
import { uploadDocument, getDocumentUrl, deleteDocument } from "../lib/grant-admin/storage";
import { logger } from "../lib/logger";

const router: Router = Router({ mergeParams: true });

// Store files in memory so we can pass the buffer directly to Supabase
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB — matches Supabase bucket limit
  },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/jpeg",
      "image/png",
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  },
});

function getSessionId(req: Request): string | null {
  const sid = req.headers["x-session-id"];
  if (typeof sid !== "string" || !/^[0-9a-f-]{36}$/.test(sid)) return null;
  return sid;
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Unknown error";
}

/**
 * Verify that the session owns the given application and return its row.
 * Returns null if the application does not exist or belongs to a different session.
 */
async function getOwnedApplication(applicationId: string, sessionId: string) {
  const [app] = await db
    .select()
    .from(grantApplicationsTable)
    .where(
      and(
        eq(grantApplicationsTable.id, applicationId),
        eq(grantApplicationsTable.sessionId, sessionId),
      ),
    )
    .limit(1);

  return app ?? null;
}

// ─── POST /api/applications/:id/documents ─────────────────────────────────
// Accepts multipart/form-data with a "file" field and an optional
// "documentType" text field. Uploads the file to Supabase Storage and
// persists metadata to grant_application_documents.
// Returns the persisted row plus a short-lived signed URL.

router.post(
  "/",
  upload.single("file"),
  async (req: Request, res: Response) => {
    const sessionId = getSessionId(req);
    if (!sessionId) {
      res.status(400).json({ error: "X-Session-ID header required" });
      return;
    }

    const { id: applicationId } = req.params as { id: string };

    let app;
    try {
      app = await getOwnedApplication(applicationId, sessionId);
    } catch (err: unknown) {
      logger.error({ err }, "DB lookup failed during document upload");
      res.status(500).json({ error: "Failed to verify application ownership" });
      return;
    }

    if (!app) {
      res.status(404).json({ error: "Application not found" });
      return;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "file field is required (multipart/form-data)" });
      return;
    }

    const documentType =
      typeof req.body.documentType === "string" ? req.body.documentType : undefined;

    const documentId = randomUUID();
    let storagePath: string | null = null;

    try {
      const result = await uploadDocument(
        applicationId,
        documentId,
        file.originalname,
        file.buffer,
        file.mimetype,
      );
      storagePath = result.storagePath;

      const [doc] = await db
        .insert(grantApplicationDocumentsTable)
        .values({
          id: documentId,
          applicationId,
          fileName: file.originalname,
          storagePath,
          mimeType: file.mimetype,
          fileSize: file.size,
          documentType,
        })
        .returning();

      if (!doc) {
        // DB insert returned nothing — clean up the orphaned storage object
        await deleteDocument(storagePath).catch((cleanupErr: unknown) => {
          logger.error({ cleanupErr, storagePath }, "Failed to remove orphaned storage object");
        });
        res.status(500).json({ error: "Failed to persist document metadata" });
        return;
      }

      const signedUrl = await getDocumentUrl(doc.storagePath).catch(() => null);

      res.status(201).json({ ...doc, signedUrl });
    } catch (err: unknown) {
      logger.error({ err }, "Document upload failed");
      // If storage upload succeeded but DB failed, clean up the orphaned file
      if (storagePath) {
        await deleteDocument(storagePath).catch((cleanupErr: unknown) => {
          logger.error({ cleanupErr, storagePath }, "Failed to remove orphaned storage object");
        });
      }
      res.status(500).json({ error: toErrorMessage(err) });
    }
  },
);

// ─── GET /api/applications/:id/documents ──────────────────────────────────
// Returns all documents attached to the application, each enriched with a
// 1-hour signed URL for direct download.

router.get("/", async (req: Request, res: Response) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  const { id: applicationId } = req.params as { id: string };

  let app;
  try {
    app = await getOwnedApplication(applicationId, sessionId);
  } catch (err: unknown) {
    logger.error({ err }, "DB lookup failed during document list");
    res.status(500).json({ error: "Failed to verify application ownership" });
    return;
  }

  if (!app) {
    res.status(404).json({ error: "Application not found" });
    return;
  }

  try {
    const docs = await db
      .select()
      .from(grantApplicationDocumentsTable)
      .where(eq(grantApplicationDocumentsTable.applicationId, applicationId))
      .orderBy(grantApplicationDocumentsTable.createdAt);

    const withUrls = await Promise.all(
      docs.map(async (doc) => {
        const signedUrl = await getDocumentUrl(doc.storagePath).catch(() => null);
        return { ...doc, signedUrl };
      }),
    );

    res.json(withUrls);
  } catch (err: unknown) {
    logger.error({ err }, "List documents failed");
    res.status(500).json({ error: "Failed to list documents" });
  }
});

// ─── DELETE /api/applications/:id/documents/:docId ────────────────────────
// Removes a document from Supabase Storage and the DB.
// Only permitted while the parent application is in draft status.

router.delete("/:docId", async (req: Request, res: Response) => {
  const sessionId = getSessionId(req);
  if (!sessionId) {
    res.status(400).json({ error: "X-Session-ID header required" });
    return;
  }

  const { id: applicationId, docId } = req.params as { id: string; docId: string };

  let app;
  try {
    app = await getOwnedApplication(applicationId, sessionId);
  } catch (err: unknown) {
    logger.error({ err }, "DB lookup failed during document delete");
    res.status(500).json({ error: "Failed to verify application ownership" });
    return;
  }

  if (!app) {
    res.status(404).json({ error: "Application not found" });
    return;
  }

  if (app.applicationStatus !== "draft") {
    res
      .status(409)
      .json({ error: "Documents can only be deleted while the application is a draft" });
    return;
  }

  try {
    const [doc] = await db
      .select()
      .from(grantApplicationDocumentsTable)
      .where(
        and(
          eq(grantApplicationDocumentsTable.id, docId),
          eq(grantApplicationDocumentsTable.applicationId, applicationId),
        ),
      )
      .limit(1);

    if (!doc) {
      res.status(404).json({ error: "Document not found" });
      return;
    }

    // Delete DB row first so the document is immediately invisible to the client.
    // If storage delete subsequently fails, the file becomes orphaned (unreachable
    // via list/download) but does not affect user-visible state.
    await db
      .delete(grantApplicationDocumentsTable)
      .where(eq(grantApplicationDocumentsTable.id, docId));

    await deleteDocument(doc.storagePath).catch((storageErr: unknown) => {
      logger.error(
        { storageErr, storagePath: doc.storagePath, docId },
        "DB row deleted but Supabase Storage delete failed — orphaned file may need manual cleanup",
      );
    });

    res.json({ deleted: true });
  } catch (err: unknown) {
    logger.error({ err }, "Delete document failed");
    res.status(500).json({ error: toErrorMessage(err) });
  }
});

// ─── Multer error handler ──────────────────────────────────────────────────
// Catches multer-specific errors (file too large, wrong type) and returns
// structured JSON with the appropriate HTTP status code.

router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(status).json({ error: `File upload error: ${err.message}` });
    return;
  }
  if (err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: "Unexpected upload error" });
});

export default router;
