import { pgTable, text, integer, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { grantApplicationsTable } from "./grant-applications";

/**
 * Tracks document metadata for files uploaded to Supabase Storage by
 * portal applicants using the session-based grant_applications flow.
 *
 * Mirrors the structure of application_documents but references the
 * grant_applications table instead of the normalized applications table.
 * The storage path links to the `documents` bucket in Supabase Storage.
 */
export const grantApplicationDocumentsTable = pgTable(
  "grant_application_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => grantApplicationsTable.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    documentType: text("document_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("grant_application_documents_application_id_idx").on(t.applicationId)],
);

export type GrantApplicationDocument = typeof grantApplicationDocumentsTable.$inferSelect;
export type InsertGrantApplicationDocument = typeof grantApplicationDocumentsTable.$inferInsert;
