-- =============================================================================
-- Migration: 001_grant_admin_schema.sql
-- Description: Full normalized grant administration schema for Supabase.
--              Run this directly in the Supabase SQL Editor (Project → SQL Editor).
--
-- Table creation order respects foreign key dependencies:
--   applicants → (none)
--   grants → (none)
--   applications → applicants, grants
--   application_answers → applications
--   application_documents → applications
--   ai_reviews → applications
--   human_reviews → applications
--   application_status_history → applications
--
-- NOTE: The existing `grant_applications` table is intentionally left untouched.
--       It powers the current session-based applicant-facing UI.
-- =============================================================================

-- Enable the pgcrypto extension for gen_random_uuid() if not already enabled
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- applicants
-- Stores organization / contact details for grant applicants.
-- AI agent integration point: populated when an applicant creates a profile.
-- -----------------------------------------------------------------------------
create table if not exists applicants (
  id                uuid        primary key default gen_random_uuid(),
  email             text        not null unique,
  organization_name text        not null,
  contact_name      text        not null,
  phone             text,
  address           text,
  organization_type text,
  tax_id            text,
  -- [AI AGENT] Profile JSONB can carry any additional structured fields the
  -- agent collects during intake (e.g. DUNS, SAM registration status).
  profile           jsonb       not null default '{}',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists applicants_email_idx on applicants (email);

comment on table applicants is 'Organizations / individuals that apply for grants.';

-- -----------------------------------------------------------------------------
-- grants
-- Catalog of available grant opportunities (imported from Grants.gov or manual).
-- RAG module integration point: grant requirements and eligibility text are
-- indexed here and used to ground applicant-facing AI advice.
-- -----------------------------------------------------------------------------
create table if not exists grants (
  id           uuid        primary key default gen_random_uuid(),
  external_id  text        unique,
  title        text        not null,
  agency_name  text        not null default '',
  synopsis     text,
  eligibility  text,
  award_ceiling integer,
  award_floor  integer,
  deadline     timestamptz,
  -- [RAG MODULE] categories and requirements are read by the RAG indexer to
  -- build embeddings for semantic search and contextual advice.
  categories   jsonb       not null default '[]',
  requirements jsonb       not null default '{}',
  is_active    boolean     not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists grants_external_id_idx on grants (external_id);
create index if not exists grants_is_active_idx on grants (is_active);

comment on table grants is 'Available grant opportunities. RAG module indexes synopsis and requirements.';

-- -----------------------------------------------------------------------------
-- applications
-- Central join entity linking an applicant to a specific grant opportunity.
-- AI agent integration point: creates a record when an applicant starts a form.
-- Human review module integration point: reads status to filter the review queue.
-- -----------------------------------------------------------------------------
create table if not exists applications (
  id           uuid        primary key default gen_random_uuid(),
  applicant_id uuid        not null references applicants (id) on delete cascade,
  grant_id     uuid        not null references grants (id) on delete restrict,
  -- [AI AGENT] status is updated by the agent on each stage transition.
  -- [HUMAN REVIEW MODULE] status is read to populate the staff review queue.
  status       text        not null default 'draft',
  pre_score    integer,
  submitted_at timestamptz,
  metadata     jsonb       not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists applications_applicant_id_idx on applications (applicant_id);
create index if not exists applications_grant_id_idx on applications (grant_id);
create index if not exists applications_status_idx on applications (status);

comment on table applications is 'Core application record linking applicant to grant. Central entity for all modules.';

-- -----------------------------------------------------------------------------
-- application_answers
-- Stores individual question/answer pairs per application.
-- AI agent integration point: writes answers as the applicant fills the form.
-- RAG module integration point: reads answers to provide contextual suggestions.
-- -----------------------------------------------------------------------------
create table if not exists application_answers (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        not null references applications (id) on delete cascade,
  question_key   text        not null,
  question_label text        not null,
  -- [AI AGENT] answer_text is upserted by the agent on every auto-save.
  -- [RAG MODULE] answer_text is read to provide in-context suggestions.
  answer_text    text        not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (application_id, question_key)
);

create index if not exists application_answers_application_id_idx
  on application_answers (application_id);

comment on table application_answers is 'Per-question answers. AI agent writes; RAG module reads for contextual advice.';

-- -----------------------------------------------------------------------------
-- application_documents
-- Metadata for files uploaded to Supabase Storage (`documents` bucket).
-- RAG module integration point: extracted_text is indexed for semantic retrieval.
-- -----------------------------------------------------------------------------
create table if not exists application_documents (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        not null references applications (id) on delete cascade,
  file_name      text        not null,
  -- [SUPABASE STORAGE] storage_path is the object key inside the `documents`
  -- bucket, e.g. "applications/<application_id>/<uuid>/<file_name>".
  storage_path   text        not null,
  mime_type      text        not null,
  file_size      integer     not null,
  -- [RAG MODULE] extracted_text is populated after server-side text extraction
  -- and is indexed by the RAG pipeline to enable document-grounded advice.
  extracted_text text,
  document_type  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index if not exists application_documents_application_id_idx
  on application_documents (application_id);

comment on table application_documents is 'Supabase Storage metadata. RAG module indexes extracted_text.';

-- -----------------------------------------------------------------------------
-- ai_reviews
-- Structured scoring results produced by the AI pre-scoring pipeline.
-- AI agent integration point: exclusively written by the agent after scoring.
-- Human review module integration point: read to pre-populate reviewer context.
-- -----------------------------------------------------------------------------
create table if not exists ai_reviews (
  id                     uuid        primary key default gen_random_uuid(),
  application_id         uuid        not null references applications (id) on delete cascade,
  -- [AI AGENT] All columns below are written by the AI scoring pipeline.
  model                  text        not null,
  overall_score          integer,
  grade                  text,
  headline               text,
  strengths              jsonb       not null default '[]',
  areas_for_improvement  jsonb       not null default '[]',
  section_scores         jsonb       not null default '[]',
  constructive_feedback  text,
  raw_response           jsonb,
  -- [HUMAN REVIEW MODULE] reads overall_score and section_scores to give
  -- reviewers an AI-assisted starting point before they write their own review.
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists ai_reviews_application_id_idx on ai_reviews (application_id);

comment on table ai_reviews is 'AI scoring results. Written by AI agent; read by human review module for context.';

-- -----------------------------------------------------------------------------
-- human_reviews
-- Decisions and feedback entered by program staff reviewers.
-- Human review module integration point: this is the primary write target for
-- the staff-facing review tool.
-- AI agent integration point: may read decisions over time for feedback loops.
-- -----------------------------------------------------------------------------
create table if not exists human_reviews (
  id               uuid        primary key default gen_random_uuid(),
  application_id   uuid        not null references applications (id) on delete cascade,
  reviewer_name    text        not null,
  reviewer_email   text,
  -- [HUMAN REVIEW MODULE] decision and score are set by the reviewer.
  -- Valid decisions: 'approve' | 'reject' | 'request-revisions' | 'pending'
  decision         text        not null,
  score            integer,
  notes            text,
  section_feedback jsonb       not null default '{}',
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists human_reviews_application_id_idx on human_reviews (application_id);
create index if not exists human_reviews_decision_idx on human_reviews (decision);

comment on table human_reviews is 'Staff reviewer decisions. Written by human review module; AI agent may read for learning.';

-- -----------------------------------------------------------------------------
-- application_status_history
-- Immutable append-only log of every status transition.
-- AI agent integration point: writes an entry on each status change.
-- Human review module integration point: writes entries when making decisions.
-- -----------------------------------------------------------------------------
create table if not exists application_status_history (
  id             uuid        primary key default gen_random_uuid(),
  application_id uuid        not null references applications (id) on delete cascade,
  from_status    text,
  to_status      text        not null,
  -- [AI AGENT] changed_by = 'ai-agent' for automated transitions.
  -- [HUMAN REVIEW MODULE] changed_by = reviewer email for staff decisions.
  changed_by     text,
  reason         text,
  metadata       jsonb       not null default '{}',
  created_at     timestamptz not null default now()
);

create index if not exists application_status_history_application_id_idx
  on application_status_history (application_id);

comment on table application_status_history is 'Append-only status audit trail. AI agent and human review module both write here.';

-- =============================================================================
-- Suggested Row Level Security (RLS) policies
-- NOTE: RLS is NOT enabled here — apply manually in Supabase once you have
--       an auth strategy in place.
--
-- Applicant-facing (service role key bypasses RLS):
--   ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY "applicants_own_applications"
--     ON applications FOR ALL
--     USING (applicant_id = auth.uid()::uuid);
--
-- Staff-facing (restrict human_reviews to authenticated staff):
--   ALTER TABLE human_reviews ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY "staff_only_human_reviews"
--     ON human_reviews FOR ALL
--     USING (auth.jwt() ->> 'role' = 'staff');
--
-- Read-only public access to grants catalog:
--   ALTER TABLE grants ENABLE ROW LEVEL SECURITY;
--   CREATE POLICY "public_read_active_grants"
--     ON grants FOR SELECT
--     USING (is_active = true);
-- =============================================================================
