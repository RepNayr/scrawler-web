# System Architecture

## Workspace

- `apps/web`: React, TypeScript, Vite UI; calls the local API through `apps/web/src/api.ts`.
- `apps/api`: Fastify API, Playwright crawler, SQLite repositories, analysis, reconstruction, Studio, local Git, and optional AI adapter.
- `packages/shared`: TypeScript contracts shared by web and API.

## Data and artifacts

SQLite is the local source of truth. Projects own crawl runs; crawl runs own crawled pages, asset inventory rows, analysis reports, and reconstruction runs. Asset binary files and page artifacts are stored under the configured artifacts directory, not in SQLite.

Asset rows use a stable ID and include canonical/final URL, category/MIME, response/browser observations, size, selected metadata, source pages, discovery methods, retry/status/error, hash, and storage/archive-related paths. Additive column checks migrate older page and asset tables without resetting the database.

## Crawl and asset flow

1. `POST /api/projects/:id/crawl` creates a run and starts the Playwright crawler.
2. The crawler validates public HTTP(S) targets, captures same-origin pages, observes browser resources, and performs bounded scroll/interaction discovery.
3. Source HTML, settled DOM, CSS, JavaScript, network observations, and Performance entries are normalized and merged.
4. Discovered resources are registered in SQLite and downloaded sequentially with URL validation, redirect checks, retry, timeout, cancellation, and byte/count limits.
5. Page and asset results are persisted, including failed/skipped/blocked outcomes and discovery-limit details.
6. `GET /api/crawl-runs/:id/assets` returns a page of asset summaries, a run-wide report, and filtered pagination metadata.
7. `GET /api/crawl-runs/:id/archive.zip` streams a ZIP with URL-shaped pages/assets, rewritten known local references, screenshots, README, and a manifest. A crawl's depth-zero page is written to the root `index.html`.

## Current asset API

- `GET /api/crawl-runs/:id/assets`: pagination plus optional category/status filters; report covers the whole run. Local storage and archive paths are omitted from API results.
- `GET /api/crawl-runs/:id/archive.zip`: terminal crawl export; rejects pending/running runs.

Other APIs cover health, projects, crawl lifecycle/results, analysis, reconstruction, Studio, validation, AI tasks, platform status, notifications, and project import/export. See [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).

## Current UI shape

The React router provides Overview, Projects, project creation/detail, History, Activity placeholder, and AI settings. The project detail still composes crawl, inline asset inventory, analysis, reconstruction, and Studio sections on one page; it does not yet have the specified project tabs or redesigned application shell.

## Security boundaries

The API binds to loopback by default. URL checks restrict targets to HTTP(S), reject credentials and private-network resolutions, and the browser context routes requests through public-URL validation. Resource downloads manually revalidate redirects. Native robots/sitemap fetch redirect handling and DNS-to-connection rebinding remain limitations; see [SECURITY_MODEL.md](./SECURITY_MODEL.md).
