import { pgTable, text, integer, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { applicationsTable } from "./applications";

/**
 * Tracks document metadata for files uploaded to Supabase Storage.
 * The storage path links to the `documents` bucket in Supabase Storage.
 * The RAG module reads `extractedText` to build its knowledge base.
 */
export const applicationDocumentsTable = pgTable(
  "application_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationsTable.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size").notNull(),
    extractedText: text("extracted_text"),
    documentType: text("document_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("application_documents_application_id_idx").on(t.applicationId)],
);

export type ApplicationDocument = typeof applicationDocumentsTable.$inferSelect;
export type InsertApplicationDocument = typeof applicationDocumentsTable.$inferInsert;
