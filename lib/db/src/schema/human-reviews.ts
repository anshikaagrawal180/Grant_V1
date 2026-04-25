import { pgTable, text, integer, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { applicationsTable } from "./applications";

/**
 * Records decisions and feedback entered by human reviewers (program staff).
 * Written by the human review module (staff-facing admin tool).
 * The AI agent may read this to learn from reviewer corrections over time.
 */
export const humanReviewsTable = pgTable(
  "human_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationsTable.id, { onDelete: "cascade" }),
    reviewerName: text("reviewer_name").notNull(),
    reviewerEmail: text("reviewer_email"),
    decision: text("decision").notNull(),
    score: integer("score"),
    notes: text("notes"),
    sectionFeedback: jsonb("section_feedback").notNull().default("{}"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("human_reviews_application_id_idx").on(t.applicationId),
    index("human_reviews_decision_idx").on(t.decision),
  ],
);

export type HumanReview = typeof humanReviewsTable.$inferSelect;
export type InsertHumanReview = typeof humanReviewsTable.$inferInsert;
