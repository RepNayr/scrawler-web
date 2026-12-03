# Testing Strategy

## Available checks

- `npm.cmd test`: configured API test suite (`apps/api/test/**/*.test.ts`).
- `npm.cmd run typecheck`: shared, API, and web TypeScript checks.
- `npm.cmd run build`: shared package, API, and web production build.
- `npm.cmd run lint`: API and web lint scripts; run when changing related code.

## Current verified baseline

Audit run on 2026-12-03:

- API tests: 21 passed, 0 failed.
- Workspace typecheck: passed.
- Root build: passed for shared, API, and web.

The API suite covers project/URL validation, crawl-result persistence, asset registration/reporting, API filtering/pagination, selected asset normalization and image metadata, byte limits, resource discovery helpers, archive manifest/rewriting, analysis, reconstruction/Studio, validation, AI defaults, and platform features.

## Coverage gaps

- No React component/unit test suite.
- No browser E2E suite for project tabs, asset filters/list states, responsive navigation, or Studio.
- No controlled local website integration test exercising the complete Playwright discovery/download/cancellation pipeline.
- No visual regression coverage.
- Interaction-discovery tests cover candidate classification and helper merging, not actual browser interactions/lazy loading.
- Redirect revalidation, DNS behavior, concurrent crawl limits, download cancellation, and duplicate-content storage behavior lack focused regression tests.
- Manual audit inspection verified the empty asset state and checked 375px/1280px document width; it did not verify a populated asset list or the full workflow checklist.

## Required regression checklist

Before declaring the master prompt complete, verify:

1. Project create/list/detail/delete and project import/export.
2. Crawl configuration, start, progress, cancellation, page/error persistence, and archive download.
3. Asset list/report/filter/sort/detail/previews, source-page relationships, and manifest consistency using a controlled local fixture.
4. HTML/CSS/JS/network discovery, lazy loading, safe interaction limits, failures, retries, byte caps, and cancellation.
5. Analysis, reconstruction, Studio file save/checkpoint/restore/build/validation/local Git.
6. AI status and opt-in behavior with and without a configured provider; do not claim external provider connectivity without credentials/configuration.
7. Desktop, tablet, and mobile layouts with keyboard and screen-reader labels.
8. URL-safety regression tests and archive path/partial-failure checks.

Report only checks actually run and distinguish automated results from manual inspection.
