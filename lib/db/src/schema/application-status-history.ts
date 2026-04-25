import { pgTable, text, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { applicationsTable } from "./applications";

/**
 * Immutable append-only log of every status transition for an application.
 * Written by the AI agent on submission and by the human review module on
 * decision (approve/reject/request-revisions).
 */
export const applicationStatusHistoryTable = pgTable(
  "application_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationsTable.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    changedBy: text("changed_by"),
    reason: text("reason"),
    metadata: jsonb("metadata").notNull().default("{}"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("application_status_history_application_id_idx").on(t.applicationId)],
);

export type ApplicationStatusHistory =
  typeof applicationStatusHistoryTable.$inferSelect;
export type InsertApplicationStatusHistory =
  typeof applicationStatusHistoryTable.$inferInsert;
