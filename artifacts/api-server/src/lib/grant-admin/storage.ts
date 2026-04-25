/**
 * Supabase Storage helpers for the grant admin backend.
 *
 * Provides:
 *   uploadDocument  — uploads a file buffer to the `documents` bucket and
 *                     returns the storage path used as the DB foreign key.
 *   getDocumentUrl  — returns a signed URL for secure time-limited access.
 *
 * Integration points:
 *   [AI AGENT]   calls uploadDocument via storeDocumentMetadata in helpers.ts
 *   [RAG MODULE] calls getDocumentUrl to fetch files for text extraction
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env["SUPABASE_URL"];
const SUPABASE_SERVICE_ROLE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const BUCKET = process.env["SUPABASE_STORAGE_BUCKET"] ?? "documents";

let _client: SupabaseClient | null = null;

function getStorageClient(): SupabaseClient {
  if (_client) return _client;

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set to use Supabase Storage. " +
        "See SUPABASE_SETUP.md for setup instructions.",
    );
  }

  _client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  return _client;
}

export interface UploadResult {
  storagePath: string;
  bucket: string;
}

/**
 * Uploads a file buffer to the Supabase `documents` bucket.
 *
 * Storage path convention:
 *   applications/<applicationId>/<documentId>/<fileName>
 *
 * [AI AGENT] This is called automatically by storeDocumentMetadata when an
 * applicant uploads a supporting document through the grant application portal.
 *
 * @param applicationId - UUID of the parent application record
 * @param documentId    - UUID of the application_documents row (pre-allocated)
 * @param fileName      - Original file name (used as the final path segment)
 * @param fileBuffer    - File contents as a Node.js Buffer
 * @param mimeType      - MIME type (e.g. "application/pdf")
 * @returns             - Object containing the storage path and bucket name
 */
export async function uploadDocument(
  applicationId: string,
  documentId: string,
  fileName: string,
  fileBuffer: Buffer,
  mimeType: string,
): Promise<UploadResult> {
  const client = getStorageClient();

  const storagePath = `applications/${applicationId}/${documentId}/${fileName}`;

  const { error } = await client.storage
    .from(BUCKET)
    .upload(storagePath, fileBuffer, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  return { storagePath, bucket: BUCKET };
}

/**
 * Returns a signed URL for a document stored in the `documents` bucket.
 * The URL expires after `expiresInSeconds` (default: 1 hour).
 *
 * [RAG MODULE] Use this to fetch the raw file bytes for text extraction and
 * embedding generation.
 *
 * @param storagePath     - The storage_path value from application_documents
 * @param expiresInSeconds - How long the signed URL should remain valid
 * @returns               - A signed URL string
 */
export async function getDocumentUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const client = getStorageClient();

  const { data, error } = await client.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to create signed URL for "${storagePath}": ${error?.message ?? "no URL returned"}`,
    );
  }

  return data.signedUrl;
}

/**
 * Deletes a file from the Supabase `documents` bucket.
 *
 * [HTTP ROUTE] Called by DELETE /api/applications/:id/documents/:docId
 * after the DB metadata row has already been removed. Storage deletion runs
 * second so that, on failure, no stale entry remains visible to the client.
 *
 * @param storagePath - The storage_path value from grant_application_documents
 *                      (or application_documents in the normalized-schema flow)
 */
export async function deleteDocument(storagePath: string): Promise<void> {
  const client = getStorageClient();

  const { error } = await client.storage.from(BUCKET).remove([storagePath]);

  if (error) {
    throw new Error(`Supabase Storage delete failed: ${error.message}`);
  }
}

/**
 * Ensures the `documents` bucket exists in the Supabase project.
 * Safe to call on startup — it is a no-op if the bucket already exists.
 *
 * [AI AGENT] Call this once during server initialization or migration.
 */
export async function ensureDocumentsBucketExists(): Promise<void> {
  const client = getStorageClient();

  const { data: buckets, error: listError } =
    await client.storage.listBuckets();

  if (listError) {
    throw new Error(`Failed to list Supabase buckets: ${listError.message}`);
  }

  const exists = buckets?.some((b) => b.name === BUCKET);
  if (exists) return;

  const { error: createError } = await client.storage.createBucket(BUCKET, {
    public: false,
    allowedMimeTypes: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/jpeg",
      "image/png",
    ],
    fileSizeLimit: 10_485_760,
  });

  if (createError) {
    throw new Error(
      `Failed to create Supabase bucket "${BUCKET}": ${createError.message}`,
    );
  }
}
