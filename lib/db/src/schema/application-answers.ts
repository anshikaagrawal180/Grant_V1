import { pgTable, text, timestamp, uuid, index, unique } from "drizzle-orm/pg-core";
import { applicationsTable } from "./applications";

/**
 * Stores individual question/answer pairs for each application.
 * The AI agent writes answers here as the applicant fills out the form.
 * The RAG module reads these to provide contextual suggestions.
 */
export const applicationAnswersTable = pgTable(
  "application_answers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applicationsTable.id, { onDelete: "cascade" }),
    questionKey: text("question_key").notNull(),
    questionLabel: text("question_label").notNull(),
    answerText: text("answer_text").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("application_answers_application_id_idx").on(t.applicationId),
    unique("application_answers_application_question_unique").on(
      t.applicationId,
      t.questionKey,
    ),
  ],
);

export type ApplicationAnswer = typeof applicationAnswersTable.$inferSelect;
export type InsertApplicationAnswer = typeof applicationAnswersTable.$inferInsert;
