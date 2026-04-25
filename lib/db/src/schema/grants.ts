import { pgTable, text, integer, jsonb, timestamp, uuid, index, boolean } from "drizzle-orm/pg-core";

export const grantsTable = pgTable(
  "grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    externalId: text("external_id").unique(),
    title: text("title").notNull(),
    agencyName: text("agency_name").notNull().default(""),
    synopsis: text("synopsis"),
    eligibility: text("eligibility"),
    awardCeiling: integer("award_ceiling"),
    awardFloor: integer("award_floor"),
    deadline: timestamp("deadline", { withTimezone: true }),
    categories: jsonb("categories").notNull().default("[]"),
    requirements: jsonb("requirements").notNull().default("{}"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("grants_external_id_idx").on(t.externalId),
    index("grants_is_active_idx").on(t.isActive),
  ],
);

export type Grant = typeof grantsTable.$inferSelect;
export type InsertGrant = typeof grantsTable.$inferInsert;
