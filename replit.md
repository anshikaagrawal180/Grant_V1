# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Contains two primary artifacts:
1. **San Jose 311 Document Search** — RAG demo app
2. **Grant Admission Portal** — Full applicant-facing grants discovery + application workflow + AI scoring platform

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec at `lib/api-spec/openapi.yaml`)
- **Build**: esbuild (CJS bundle)
- **AI**: Gemini via Replit AI Integrations proxy (`AI_INTEGRATIONS_GEMINI_BASE_URL` + `AI_INTEGRATIONS_GEMINI_API_KEY`); embedding uses `text-embedding-004` (falls back to BM25 if unavailable)
- **Forms**: react-hook-form + zod resolver
- **Date utilities**: date-fns

## Artifacts

### Grant Admission Portal (`artifacts/grant-assistant/`)
- React + Vite SPA, served at `/grant-assistant/`
- Professional civic-tech grant portal: navy/emerald theme, Inter font
- Session-based: UUID stored in `localStorage` as `grant-portal-session`, sent as `X-Session-ID` header
- Pages:
  - `/` — Dashboard: "My Applications" card row + live Grants.gov search
  - `/grant/:oppId` — Grant Detail: opportunity info, funding, timeline, "Start Application" CTA
  - `/apply/:id` — Application Workspace: 3-tab workflow (Form+Coach | Pre-Score | Submit)
  - `/chat` — RAG Assistant: Q&A over knowledge base
  - `/library` — Knowledge Base: document management
- Application Workspace features:
  - Tab 1: 8-section form (org info, project, need, goals, methods, eval, budget, certs) with 2s debounced auto-save + AI Coach sidebar
  - Tab 2: Pre-Score Report Card (grade A-F, clarity/feasibility/alignment per section, strengths/improvements)
  - Tab 3: Summary & Final Submit (read-only review, locked after submit)
- Key frontend files:
  - `src/pages/application-workspace.tsx` — full 3-tab workspace
  - `src/pages/search.tsx` — dashboard + grant search
  - `src/pages/grant-detail.tsx` — grant detail + start application
  - `src/lib/session.ts` — session UUID management + sessionHeaders()
- Key backend files:
  - `artifacts/api-server/src/routes/applications.ts` — CRUD, auto-save, score, submit, advise
  - `artifacts/api-server/src/routes/grants-gov.ts` — Grants.gov proxy

### San Jose 311 Document Search (`artifacts/sj-311-search/`)
- React + Vite single-page app, served at `/`
- Demonstrates RAG in the browser
- Key files: `src/lib/reports.ts`, `src/lib/rag.ts`, `src/pages/Home.tsx`

### API Server (`artifacts/api-server/`)
- Express 5 backend serving both apps at `/api/`
- Routes:
  - `/api/grants-gov/*` — Grants.gov search, detail, AI assess, AI draft
  - `/api/grants/*` — RAG knowledge base
  - `/api/applications/*` — Grant application CRUD + AI scoring
- Session validation: `X-Session-ID` must be UUID format `/^[0-9a-f-]{36}$/`
- OpenAI client: `artifacts/api-server/src/lib/openai-client.ts`

## Database Schema

### `grant_applications` table (`lib/db/src/schema/grant-applications.ts`)
- `id` (uuid, PK)
- `sessionId` (varchar 36) — anonymous user session
- `grantId`, `grantTitle`, `agencyName` — grant reference
- `formData` (jsonb) — 8-section form fields
- `applicationStatus` (varchar) — draft | scored | submitted
- `aiFeedback` (jsonb) — full scoring rubric result
- `preScore` (integer) — overall score 0-100
- `createdAt`, `updatedAt`

## API Client

Generated hooks in `lib/api-client-react/src/generated/api.ts`:
- `useListApplications`, `useCreateApplication`, `useGetApplication`
- `useAutoSaveApplication`, `useScoreApplication`, `useSubmitApplication`
- `useDeleteApplication`, `useAdviseApplication`
- `useSearchGrantsGov`, `useGetGrantOpportunity`
- Query key helpers: `getListApplicationsQueryKey`, `getGetApplicationQueryKey`

## RAG Architecture (PDF-backed Grant Assistant)

### Two-store design
- **`vectorStore`** (`lib/rag/vector-store.ts`) — PDF grant documents, Gemini embeddings + BM25 fallback, persistent cache at `data/vector-cache.json`
- **`ragStore`** (`lib/rag/store.ts`) — Seed knowledge base (general grant writing topics), TF-IDF only; used by `applications.ts` scoring

### PDF pipeline
1. `pdf-loader.ts` parses 3 PDFs from `attached_assets/` via `pdf-parse/lib/pdf-parse.js`
2. `chunker.ts` cleans (strips TOC, portal chrome, page headers) and splits into paragraph-aware chunks (~1 400 chars, section-header-anchored)
3. `vector-store.ts` indexes chunks with Gemini embeddings (or BM25 if unavailable); persists JSON cache
4. `grants.ts` `/ask` route: detects grant, classifies intent, retrieves top-5 chunks, builds natural context block, generates grounded answer with Gemini

### Chat assistant intelligence upgrades
- **Intent classification**: `classifyIntent()` maps each question to `factual | eligibility | process | general`; each intent type gets a tailored instruction hint in the user prompt
- **Conversational system prompt**: No mechanical `[Source N]` on every claim; AI synthesizes, cites naturally inline ("The guidelines require…"), adapts format to question type
- **Natural context framing**: Context block is grouped by section hint with `--- Section ---` headers instead of generic `[Source 1]` labels
- **Smarter routing**: General knowledge questions route to ragStore first; only escalate to clarification if ragStore also returns nothing AND question looks program-specific
- **Structured fallback**: When Gemini is unavailable, compose readable section-grouped prose instead of raw chunk dumps
- **Gemini API fix**: `apiVersion: ""` added to `GoogleGenAI` client — prevents the SDK from prepending `/v1beta/` which the Replit proxy doesn't support
- **Markdown rendering**: Frontend uses `react-markdown` + `remark-gfm` so AI output (bold, bullets, numbered steps) renders correctly
- **Bubble distinction**: User = blue, assistant = muted/card background — clearly distinguishable

### Key bug fixes (RAG refactor)
- **TOC poisoning**: section-header-aware split + TOC strip; header-only chunks discarded
- **Overlap contamination**: `overlap=0` + fixed `slice(-0)` JavaScript footgun
- **BM25 N mismatch**: IDF uses full corpus size (`this.chunks.length`), not filtered candidate count
- **Section-label propagation**: `sectionHint` prepended to BM25 index text so "eligibility" flows into all sub-chunks of that section
- **Debug endpoints**: `GET /api/grants/debug/chunks/:docId`, `POST /api/grants/debug/retrieve`

### Grant documents
- `pdf_general_operating_support` — CA Arts Council General Operating Support
- `pdf_wildfire_prevention` — San Gabriel & Lower LA Rivers Conservancy Wildfire Prevention
- `pdf_sj_operating_grant` — San José Office of Cultural Affairs Operating Grant 2026-2027

## AI Scoring Rubric

Scoring produces JSON with:
- `overallScore` (0-100), `grade` (A-F), `headline` (string)
- `sections[]` — per-section: name, score, clarity, feasibility, alignment, feedback
- `strengths[]`, `areasForImprovement[]`, `constructiveFeedback`
