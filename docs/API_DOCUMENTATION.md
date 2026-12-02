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

`POST /api/crawl-runs/:id/cancel`

`GET /api/crawl-runs/:id/archive.zip`

Downloads a ZIP with the settled browser DOM where available (original HTML source as fallback), a URL-shaped local site tree, rewritten links for captured pages/assets, screenshots, and a `manifest.json`. The ZIP contains a top-level `index.html` to browse captured pages. Images, stylesheets and their imports, scripts and module imports, fonts, and supported audio/video resources are included when they pass the public-URL, content-type, and size checks. Crawls wait for common loading indicators for up to 15 seconds before capturing the page; entrance/loading animations are therefore captured after completion rather than replayed. Serve the extracted folder over HTTP (for example `python -m http.server 8000`) rather than opening it through `file://` so JavaScript modules can run. Runtime APIs and framework-specific server-rendered route data may still prevent a fully offline mirror. The crawl must be terminal.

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
