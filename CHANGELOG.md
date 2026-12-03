# Changelog

## 2026-12-03

- Added the initial per-crawl asset inventory panel with category/status filters, pagination, summary metrics, and loading/error/empty states.
- Added responsive inventory styling and prevented mobile crawl-control overflow.
- Audited the implementation against the master prompt and synchronized status, roadmap, architecture, security, testing, and limitation documentation. The full UI redesign remains incomplete.

## 2026-12-02

- Added the run-level asset inventory API with filtering, pagination, and aggregate completeness reporting.
- Integrated persisted asset inventory, hashes, statuses, metadata, and partial-failure reporting into streamed ZIP archives.
- Expanded asset discovery across HTML, rendered DOM, CSS, JavaScript, browser observations, Performance entries, lazy loading, and bounded interactions.
- Added the SQLite asset foundation, type registry, selected image metadata extraction, content hashes, retry/status tracking, and resource limits.

## 2026-12-01

- Added Phase 2 crawl run and crawled-page persistence.
- Added Playwright crawler foundation with page and depth limits.
- Added public-URL validation and private-network SSRF guards.
- Added project crawl controls and live crawl-result UI.

## 2026-12-01

- Created the Phase 1 application foundation.
- Added local project persistence and REST APIs.
- Added the responsive React workspace dashboard.
- Added implementation and security documentation.
