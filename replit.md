# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Contains two primary artifacts:
1. **San Jose 311 Document Search** — RAG demo app
2. **Grant Application Assistant** — Full applicant-facing grants discovery + AI assessment platform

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
- **AI**: OpenAI via Replit AI Integrations proxy (`AI_INTEGRATIONS_OPENAI_BASE_URL` + `AI_INTEGRATIONS_OPENAI_API_KEY`)

## Artifacts

### Grant Application Assistant (`artifacts/grant-assistant/`)
- React + Vite single-page app, served at `/grant-assistant/`
- Full applicant-facing grants discovery and AI-powered assessment platform
- Pages:
  - `/` — Grant Search: live search of Grants.gov opportunities (keyword, status filter, pagination)
  - `/grant/:oppId` — Grant Detail: full opportunity info, dates, funding, eligibility, synopsis
  - `/assess/:oppId` — AI Fit Assessment: intake form + AI-powered fit report + AI draft writing
  - `/chat` — RAG Assistant: Q&A over uploaded grant knowledge base
  - `/library` — Knowledge Base: document management and stats
- Data source: Grants.gov public REST API (no API key required)
  - Search: `POST https://apply07.grants.gov/grantsws/rest/opportunities/search/`
  - Detail: `POST https://apply07.grants.gov/grantsws/rest/opportunity/details` (form-encoded)
- AI: GPT-5.4 via Replit AI Integrations for fit assessment and draft writing
- Key frontend files: `artifacts/grant-assistant/src/pages/{search,grant-detail,assess,chat,library}.tsx`
- Key backend files: `artifacts/api-server/src/routes/grants-gov.ts`, `artifacts/api-server/src/routes/grants.ts`

### San Jose 311 Document Search (`artifacts/sj-311-search/`)
- React + Vite single-page app, served at `/`
- Demonstrates RAG (Retrieval-Augmented Generation) in the browser
- 8 hardcoded 311 reports embedded via OpenAI text-embedding-3-small at page load
- Cosine similarity retrieval, side-by-side panels comparing AI answers with/without records
- Key files: `src/lib/reports.ts`, `src/lib/rag.ts`, `src/pages/Home.tsx`

### API Server (`artifacts/api-server/`)
- Express 5 backend serving both apps at `/api/`
- Routes: `/api/grants-gov/*` (Grants.gov proxy + AI tools), `/api/grants/*` (RAG knowledge base)
- OpenAI client: `artifacts/api-server/src/lib/openai-client.ts`

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/grant-assistant run dev` — run Grant Assistant app locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
