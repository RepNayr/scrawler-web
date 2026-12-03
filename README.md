# Scrawler — Website Frontend Extractor

Scrawler is a TypeScript monorepo for building a controlled website frontend extraction and reconstruction workspace.

## Current status

Scrawler has working local project management, Playwright crawling, persisted crawl/page/asset records, bounded multi-source asset discovery, streamed downloads, ZIP export with an asset manifest, evidence-backed analysis, generic React/Vite reconstruction, Studio operations, local Git helpers, and an optional AI task adapter.

The asset inventory API supports run-level listing, category/status filtering, pagination, and an aggregate report. The current web UI shows a basic inventory panel for the selected crawl; it is not yet the dedicated Assets tab/page from the design specification. The graphite monochrome redesign and full responsive shell are also still in progress. See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) and [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md).

Asset extraction is bounded and cannot guarantee a complete offline mirror of arbitrary websites. Review [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) before relying on archive completeness.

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

Only public HTTP(S) targets are intended for crawling. URL checks, browser request routing, and manual asset redirect validation are implemented, but robots/sitemap redirect validation and DNS-to-connection pinning remain limitations. See [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md).
