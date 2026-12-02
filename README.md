# Scrawler — Website Frontend Extractor

Scrawler is a TypeScript monorepo for building a controlled website frontend extraction and reconstruction workspace.

## Phase 1 status

Phase 1 provides the application foundation:

- React/Vite dark developer workspace
- Fastify REST API
- Local SQLite persistence using Node `node:sqlite`
- Project creation, listing, lookup, and deletion
- URL and protocol validation
- Health endpoint
- Responsive dashboard and navigation
- TypeScript monorepo structure

Extraction, crawling, reconstruction, AI, and enterprise features are intentionally not marked as implemented until they have real behavior and tests.

## Requirements

- Node.js 22 or newer
- npm 10 or newer

## Setup

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run dev
```

Open `http://localhost:5173`. The API listens on `http://127.0.0.1:8787`.

## Commands

```powershell
npm.cmd run dev
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
npm.cmd run lint
npm.cmd start
```

## Storage

Local SQLite data is stored at `apps/api/data/scrawler.db` by default. Set `DATABASE_PATH` in `.env` to change it. PostgreSQL and distributed storage adapters are future infrastructure and are not silently simulated.

## Security

Only HTTP and HTTPS URLs are accepted during project creation. This foundation does not crawl websites. Later browser automation will enforce private-network, redirect, timeout, concurrency, robots, and rate-limit safeguards.
