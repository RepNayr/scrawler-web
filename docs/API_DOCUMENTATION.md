# API Documentation

## Health

`GET /api/health`

Returns API and database status.

## Projects

`GET /api/projects`

`POST /api/projects`

```json
{ "name": "Example", "targetUrl": "https://example.com" }
```

`GET /api/projects/:id`

`DELETE /api/projects/:id`

## Crawl

`POST /api/projects/:id/crawl`

```json
{ "maxPages": 10, "maxDepth": 1 }
```

`GET /api/projects/:id/crawl-runs`

`GET /api/crawl-runs/:id`

Each page result includes `crawlError` (`null` on success); failed page records retain a sanitized reason such as a navigation timeout. Page navigation defaults to a 90-second timeout, configurable with `CRAWLER_TIMEOUT_MS`.

Asset discovery combines original HTML, the settled DOM, computed and accessible stylesheet rules, JavaScript modules, browser network observations, and Performance API entries. Same-origin semantic controls are explored conservatively to reveal lazy content; discovery is bounded by scroll, interaction, time, and asset-count limits. Per-page `discoveryLimitsReached` reports when a configured limit prevented further discovery. Interaction exploration can be disabled with `CRAWLER_INTERACTION_DISCOVERY=false`; its defaults are five interactions, eight scroll steps, ten seconds total, and five seconds for interaction work.

`GET /api/crawl-runs/:id/assets`

Returns paginated asset records, a run-wide completeness report, and pagination metadata. Records include available source-page/discovery-method and metadata fields. Optional query parameters: `category` (`image`, `font`, `stylesheet`, `script`, `media`, `data`, `model`, `document`, `other`, `unknown`), `status` (`pending`, `downloaded`, `failed`, `skipped`, `blocked`), `limit` (default 100, maximum 250), and `offset` (default 0, maximum 1,000,000). `pagination.total` counts records matching the filters; `report` always summarizes the entire crawl. Local storage and archive paths are not returned. MIME/source-page filtering, sorting, asset detail routes, and download retry routes are not implemented.

`POST /api/crawl-runs/:id/cancel`

`GET /api/crawl-runs/:id/archive.zip`

Downloads a ZIP with the settled browser DOM where available (original HTML source as fallback), pages at their original URL paths, rewritten links for captured pages/assets, screenshots, and a `manifest.json`. The manifest includes the crawl's asset inventory, per-asset download status, file path, SHA-256, discovery methods, and an aggregate completeness report; failed or unavailable assets remain listed with their error reason. The ZIP has no Scrawler landing page: the crawl's starting page is stored as root `index.html`, including when it redirected; other page paths are preserved. Asset requests are streamed to disk with configurable defaults of 500 assets per page, 100 MiB per file, 1 GiB total per crawl, a 5-minute per-resource timeout, and two retries (`CRAWLER_MAX_ASSETS_PER_PAGE`, `CRAWLER_MAX_ASSET_BYTES`, `CRAWLER_MAX_TOTAL_ASSET_BYTES`, `CRAWLER_RESOURCE_TIMEOUT_MS`, and `CRAWLER_ASSET_RETRIES`). ZIP generation streams files to the response, avoiding buffering the full archive in memory. The dashboard streams directly to a user-selected file in browsers with File System Access API support and uses a normal browser download elsewhere. Text resources above 50 MiB are not recursively scanned or rewritten. Crawls wait for common loading indicators for up to 15 seconds before capturing the page; entrance/loading animations are therefore captured after completion rather than replayed. Serve the extracted folder over HTTP (for example `python -m http.server 8000`) rather than opening it through `file://` so JavaScript modules can run. Runtime APIs and framework-specific server-rendered route data may still prevent a fully offline mirror. The crawl must be terminal.

## Analysis

`POST /api/crawl-runs/:id/analyze`

Generates an evidence-backed report for a completed crawl run.

`GET /api/crawl-runs/:id/analysis`

## Reconstruction

`POST /api/crawl-runs/:id/reconstruct`

Requires a completed crawl and existing analysis report. Returns a reconstruction run immediately and builds asynchronously.

`GET /api/crawl-runs/:id/reconstructions`

## Reconstruction Studio

`GET /api/reconstructions/:reconstructionId/files`

`GET /api/reconstructions/:reconstructionId/file?path=src/App.tsx`

`PUT /api/reconstructions/:reconstructionId/file`

`POST /api/reconstructions/:reconstructionId/build`

`GET /api/reconstructions/:reconstructionId/checkpoints`

`POST /api/reconstructions/:reconstructionId/checkpoints`

`POST /api/reconstructions/:reconstructionId/checkpoints/:checkpointId/restore`

Studio file operations are restricted to text source files inside the reconstruction output and reject path traversal.

## Validation

`POST /api/reconstructions/:reconstructionId/validate`

Runs a real reconstruction build plus static HTML/source checks and creates a persisted validation run.

`GET /api/reconstructions/:reconstructionId/validations`

The score is a local heuristic: 100 minus 20 per error, 8 per warning, and 3 per info. It is not a guarantee of WCAG compliance or visual parity.

## AI

`GET /api/ai/status`

`GET /api/ai/tasks?projectId=...`

`POST /api/ai/tasks`

AI task creation requires explicit `sharingEnabled: true`, 10–4000 character prompt, configured provider, and remaining token budget. API keys remain server-side environment configuration.

## Platform

`GET /api/status`

`GET /api/notifications`

`POST /api/notifications/:id/read`

`GET /api/search?q=...`

`GET /api/projects/:id/export`

`POST /api/projects/import`

Error responses use:

```json
{ "error": { "code": "ERROR_CODE", "message": "Human-readable message" } }
```
