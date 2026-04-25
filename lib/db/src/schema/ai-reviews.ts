import { pgTable, text, integer, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";
import { applicationsTable } from "./applications";

/**
 * Stores structured AI review results for each application.
 * Written exclusively by the AI agent after running the pre-scoring pipeline.
 * The human review module reads this to pre-populate reviewer context.
 */
export const aiReviewsTable = pgTable(
  "ai_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationsTable.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    overallScore: integer("overall_score"),
    grade: text("grade"),
    headline: text("headline"),
    strengths: jsonb("strengths").notNull().default("[]"),
    areasForImprovement: jsonb("areas_for_improvement").notNull().default("[]"),
    sectionScores: jsonb("section_scores").notNull().default("[]"),
    constructiveFeedback: text("constructive_feedback"),
    rawResponse: jsonb("raw_response"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_reviews_application_id_idx").on(t.applicationId)],
);

export type AiReview = typeof aiReviewsTable.$inferSelect;
export type InsertAiReview = typeof aiReviewsTable.$inferInsert;
