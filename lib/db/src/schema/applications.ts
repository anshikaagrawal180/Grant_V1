import { pgTable, text, integer, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { applicantsTable } from "./applicants";
import { grantsTable } from "./grants";

export const applicationsTable = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicantId: uuid("applicant_id")
      .notNull()
      .references(() => applicantsTable.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => grantsTable.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("draft"),
    preScore: integer("pre_score"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    metadata: jsonb("metadata").notNull().default("{}"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("applications_applicant_id_idx").on(t.applicantId),
    index("applications_grant_id_idx").on(t.grantId),
    index("applications_status_idx").on(t.status),
  ],
);

export type Application = typeof applicationsTable.$inferSelect;
export type InsertApplication = typeof applicationsTable.$inferInsert;
