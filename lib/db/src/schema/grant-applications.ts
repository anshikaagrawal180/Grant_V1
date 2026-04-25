import { pgTable, text, integer, jsonb, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const grantApplicationsTable = pgTable("grant_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id").notNull(),
  grantId: text("grant_id").notNull(),
  grantTitle: text("grant_title").notNull(),
  agencyName: text("agency_name").notNull().default(""),
  formData: jsonb("form_data").notNull().default("{}"),
  applicationStatus: text("application_status").notNull().default("draft"),
  aiFeedback: jsonb("ai_feedback"),
  preScore: integer("pre_score"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertGrantApplicationSchema = createInsertSchema(grantApplicationsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const selectGrantApplicationSchema = createSelectSchema(grantApplicationsTable);

export type GrantApplication = typeof grantApplicationsTable.$inferSelect;
export type InsertGrantApplication = z.infer<typeof insertGrantApplicationSchema>;
