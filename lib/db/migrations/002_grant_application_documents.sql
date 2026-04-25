-- =============================================================================
-- Migration: 002_grant_application_documents.sql
-- Description: Adds the grant_application_documents table for tracking files
--              uploaded by portal applicants through the session-based grant
--              application flow.
--
--              This table references grant_applications.id (NOT applications.id)
--              because the portal uses session-keyed grant_applications records,
--              not the normalized applications table.
--
-- Run this directly in the Supabase SQL Editor (Project → SQL Editor) or via
-- your chosen migration runner after 001_grant_admin_schema.sql has been applied.
-- =============================================================================

create table if not exists grant_application_documents (
  id               uuid        primary key default gen_random_uuid(),
  application_id   uuid        not null
                               references grant_applications(id) on delete cascade,
  file_name        text        not null,
  storage_path     text        not null,
  mime_type        text        not null,
  file_size        integer     not null,
  document_type    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists grant_application_documents_application_id_idx
  on grant_application_documents(application_id);
