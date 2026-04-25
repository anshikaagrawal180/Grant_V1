import { pgTable, text, jsonb, timestamp, uuid, index } from "drizzle-orm/pg-core";

export const applicantsTable = pgTable(
  "applicants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    organizationName: text("organization_name").notNull(),
    contactName: text("contact_name").notNull(),
    phone: text("phone"),
    address: text("address"),
    organizationType: text("organization_type"),
    taxId: text("tax_id"),
    profile: jsonb("profile").notNull().default("{}"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("applicants_email_idx").on(t.email)],
);

export type Applicant = typeof applicantsTable.$inferSelect;
export type InsertApplicant = typeof applicantsTable.$inferInsert;
