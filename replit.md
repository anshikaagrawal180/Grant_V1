# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Contains a San Jose 311 Document Search Assistant (RAG demo app) as the primary artifact.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Artifacts

### San Jose 311 Document Search (`artifacts/sj-311-search/`)
- React + Vite single-page app, served at `/`
- Demonstrates RAG (Retrieval-Augmented Generation) in the browser
- 8 hardcoded 311 reports embedded via OpenAI text-embedding-3-small at page load
- Cosine similarity retrieval, side-by-side panels comparing AI answers with/without records
- Uses GPT-4o-mini for completion, displays cost breakdown
- **Requires**: `OPENAI_API_KEY` secret (exposed to browser via Vite `envPrefix: ["VITE_", "OPENAI_"]`)
- Key files: `src/lib/reports.ts`, `src/lib/rag.ts`, `src/pages/Home.tsx`

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/sj-311-search run dev` — run the 311 search app locally

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
