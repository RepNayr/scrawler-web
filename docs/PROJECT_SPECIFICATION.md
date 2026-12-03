# Project Specification

## Product

Scrawler is a local Website Frontend Extractor for inspecting authorized, publicly accessible websites. It combines project/crawl management, asset discovery and download tracking, ZIP export, evidence-backed analysis, generic frontend reconstruction, Studio operations, and optional server-configured AI tasks.

This document tracks the master prompt's product requirements against current behavior. It is not a claim that the complete redesign or arbitrary-site extraction is finished.

## Implemented capabilities

- Local project CRUD and SQLite persistence.
- Playwright page crawling with same-origin page discovery, bounded page/depth settings, cancellation, screenshots, original/settled HTML artifacts, and visible page errors.
- Persisted crawl asset records with category, URL/final URL, MIME/status, size, selected image dimensions, SHA-256, source-page references, discovery methods, and error state.
- HTML, rendered DOM, CSS/CSSOM, JavaScript, browser-network, Performance API, bounded scrolling, and conservative semantic-control discovery.
- Configurable per-page asset count, per-file and per-crawl byte limits, request timeouts, retries, and exploration limits.
- ZIP export with URL-shaped page/asset paths, rewritten known local references, screenshot files, asset manifest, completeness report, and partial-failure entries.
- Run-level asset API with category/status filters and pagination.
- Evidence-backed analysis, generic React/Vite reconstruction, Studio file/checkpoint/build/validation and local Git operations.
- Optional AI provider adapter with server-side credentials and explicit per-task sharing consent.

## Partial capabilities

- The asset UI is an inline panel attached to a selected crawl run. The required project tabs and dedicated Assets page are absent.
- Asset list presentation lacks sorting, MIME/source-page filters, expandable rows, detail drawer, supported previews, and a complete exploration/completeness panel.
- The existing shell and pages have not received the specified graphite-monochrome redesign.
- Crawler discovery and completeness are bounded; certain asset formats, runtime-only resources, metadata, and redirect handling remain incomplete.
- Content duplicates are identified but their downloaded bytes/files are not deduplicated.
- The existing Studio is a functional text-area-based editor, not the IDE-inspired workspace requested in the master prompt.

## Not implemented or not verified

- Complete design foundation, shell, page redesign, and interaction refinements.
- Dedicated asset detail/preview workflows and UI filtering/sorting by MIME/source page.
- Complete frontend/E2E test coverage and full manual smoke coverage for every workflow.
- Complete recovery of arbitrary runtime-generated, authenticated, canvas/WebGL, blob, data-URL, or API-driven content.

## Design direction

The target remains the master prompt's graphite monochrome Scrawler workspace: no blue/purple accent identity or decorative logo icon; a contextual topbar; only supported primary navigation; project-detail underline tabs; factual asset states; accessible touch/focus behavior; and adaptive desktop/tablet/mobile layouts.

See [IMPLEMENTATION_ROADMAP.md](./IMPLEMENTATION_ROADMAP.md) for phase status and [KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md) for extraction and UI limitations.
