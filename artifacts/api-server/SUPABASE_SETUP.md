# Supabase Setup Guide — Grant Admin Backend

This guide explains how to provision the normalized grant-admin schema on
Supabase and wire it into the API server.

---

## Why Supabase Free is appropriate for this MVP

Supabase Free gives you:
- A managed PostgreSQL 15 database (500 MB, plenty for early-stage grant data)
- Built-in Storage for document uploads (1 GB)
- REST and Realtime APIs auto-generated from your schema
- Row Level Security (RLS) enforcement built into the database engine
- Automatic backups (daily on Free, point-in-time on Pro)

For an MVP processing a small number of grant applications, Free tier is more
than sufficient. When concurrent submissions grow past ~100/month, upgrade to
Supabase Pro ($25/month) for dedicated compute and extended storage.

---

## 1. Create a Supabase project

1. Go to <https://supabase.com> and sign in.
2. Click **New Project**.
3. Choose your organization, give the project a name
   (e.g. `grant-admin-mvp`), and set a strong database password.
4. Select the region closest to your deployment (e.g. `us-west-1` for
   California-focused city grants).
5. Click **Create new project** and wait for provisioning (~2 minutes).

---

## 2. Copy the connection string

1. In the Supabase dashboard, go to **Project Settings → Database**.
2. Under **Connection string**, select **URI** (not pooler unless you plan
   to use connection pooling).
3. Copy the string — it looks like:
   ```
   postgresql://postgres:[YOUR-PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres
   ```
4. Replace `[YOUR-PASSWORD]` with your actual database password.

---

## 3. Required environment variables

Set the following secrets in your deployment environment (Replit Secrets,
`.env`, or your CI/CD secrets store). **Never commit these values to source
control.**

| Variable                    | Where to find it                                                                 |
|-----------------------------|----------------------------------------------------------------------------------|
| `DATABASE_URL`              | Project Settings → Database → URI connection string (step 2 above)              |
| `SUPABASE_URL`              | Project Settings → API → Project URL                                             |
| `SUPABASE_ANON_KEY`         | Project Settings → API → `anon` public key                                       |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` key (**keep secret — bypasses RLS**)    |
| `SUPABASE_STORAGE_BUCKET`   | Name of the Storage bucket for documents (default: `documents`)                  |

---

## 4. Run the migration SQL

1. In the Supabase dashboard, go to **SQL Editor**.
2. Click **New query**.
3. Copy the entire contents of `lib/db/migrations/001_grant_admin_schema.sql`
   and paste it into the editor.
4. Click **Run** (▶). All eight tables, indexes, and comments will be created.
5. _(Optional)_ Run `lib/db/migrations/seed.sql` the same way to insert
   representative sample data for development and testing.

---

## 5. Supabase Storage — `documents` bucket

The `ensureDocumentsBucketExists()` function in
`src/lib/grant-admin/storage.ts` will automatically create the `documents`
bucket on first use if it does not exist, using the service role key.

You can also create it manually:

1. Go to **Storage** in the Supabase dashboard.
2. Click **New bucket**.
3. Name it `documents` (or whatever value you set for
   `SUPABASE_STORAGE_BUCKET`).
4. Leave **Public bucket** unchecked (documents are accessed via signed URLs).
5. Click **Create bucket**.

---

## 6. Row Level Security (RLS) — suggestions

RLS is **not enforced** in the current codebase. The service role key used
by the API server bypasses RLS entirely, which is appropriate while you are
building the product. Once you add authentication, apply the policies below
in the Supabase SQL Editor.

### Applicant-facing policies

```sql
-- Only an applicant can read their own applications
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "applicants_own_applications"
  ON applications FOR ALL
  USING (applicant_id = auth.uid()::uuid);

-- Same for answers and documents
ALTER TABLE application_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "applicants_own_answers"
  ON application_answers FOR ALL
  USING (
    application_id IN (
      SELECT id FROM applications WHERE applicant_id = auth.uid()::uuid
    )
  );
```

### Staff-facing policies (restrict to authenticated reviewers)

```sql
ALTER TABLE human_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff_only_human_reviews"
  ON human_reviews FOR ALL
  USING (auth.jwt() ->> 'role' = 'staff');

ALTER TABLE ai_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff_read_ai_reviews"
  ON ai_reviews FOR SELECT
  USING (auth.jwt() ->> 'role' = 'staff');
```

### Public read access for the grant catalog

```sql
ALTER TABLE grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public_read_active_grants"
  ON grants FOR SELECT
  USING (is_active = true);
```

> **Note:** When RLS is enabled, the service role key still bypasses all
> policies. Use the `anon` key for public-facing reads and the `service_role`
> key only in trusted server-side code.

---

## 7. Schema overview

```
applicants                    — organizations / individuals applying for grants
grants                        — available grant opportunities (Grants.gov + manual)
applications                  — central entity linking applicant ↔ grant
application_answers           — per-question answers (upserted on auto-save)
application_documents         — Supabase Storage metadata (storage_path + extracted text)
ai_reviews                    — AI pre-scoring results (written by AI agent)
human_reviews                 — staff reviewer decisions (written by review tool)
application_status_history    — immutable audit trail of status transitions
```

---

## 8. Helper functions

All database operations are exposed through typed helper functions in
`src/lib/grant-admin/helpers.ts`. Import them in your route handlers:

```typescript
import {
  createApplicant,
  createGrant,
  createApplication,
  saveApplicationAnswer,
  storeDocumentMetadata,
  submitApplication,
  saveAiReview,
  fetchFullApplication,
  fetchApplicationDashboard,
} from "../lib/grant-admin/helpers";
```

See the JSDoc comments in that file for parameter types and integration
point annotations.

---

## 9. Existing `grant_applications` table

The legacy `grant_applications` table (used by the session-based applicant
UI) is **intentionally left in place**. Do not drop or alter it. New
normalized data goes into the eight tables created by the migration above.
