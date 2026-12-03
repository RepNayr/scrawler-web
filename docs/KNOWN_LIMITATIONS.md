# Known Limitations

- SQLite is local and unsuitable for distributed or multi-user deployments.
- Phase 2 crawls are limited to same-origin links, configured page/depth budgets, and public HTTP(S) destinations.
- Each page navigation has a configurable timeout (`CRAWLER_TIMEOUT_MS`, default 90 seconds). Failed-page reasons are saved with the crawl and shown in the page list, but a page that remains unavailable or exceeds the timeout can still fail.
- Robots.txt and sitemap handling are intentionally basic: wildcard-only rules and same-origin sitemap URLs are supported.
- Crawl archives put pages at their original URL paths and rewrite known HTML/CSS/JavaScript references to local files. The crawl's starting page is stored as root `index.html`, even when it redirected; there is no generated Scrawler landing page. Settled browser DOM is preferred over the initial HTML response, so loading/entrance animations are captured after they complete rather than replayed.
- Crawls wait for page load/network idle, common loader and progress indicators to disappear for up to 15 seconds, then perform bounded scrolling and conservative same-origin interaction discovery before the configurable 0–10 second settle delay (`CRAWLER_SETTLE_DELAY_MS`, default 3 seconds). Defaults cap this at eight scroll steps, five semantic-control interactions, and ten seconds (`CRAWLER_MAX_SCROLL_STEPS`, `CRAWLER_MAX_INTERACTIONS_PER_PAGE`, `CRAWLER_MAX_EXPLORATION_MS`); set `CRAWLER_INTERACTION_DISCOVERY=false` to disable interaction discovery.
- Asset downloads are streamed to disk with configurable defaults of 500 assets per page, 100 MiB per file, 1 GiB total per crawl, and two retries. Requests are processed sequentially. Resources exceeding a byte or count budget are marked skipped; the asset inventory is persisted locally but is not exposed through API/UI yet. ZIP creation streams files rather than buffering the full archive.
- Downloads are restricted to public HTTP(S) URLs and supported static resource types. Discovery combines original HTML, rendered DOM, browser network/Performance observations, accessible CSS rules, CSS URLs/imports and image-set references, JavaScript modules and asset strings, SVG references, and HLS/DASH manifests. Per-page `discoveryLimitsReached` identifies asset-count, scroll, or interaction limits; assets only revealed beyond those bounded limits may be missed.
- Text assets over 50 MiB are still downloaded and included, but are not recursively scanned or rewritten.
- ZIPs are not guaranteed offline-ready mirrors: authenticated content, dynamic API or server-rendered route data (including framework-specific payloads), browser storage, DRM-protected media, unsupported resource types, and resources blocked by the origin or safety checks are not included.
- Reconstruction and Studio are local implementations and do not provide hosted collaboration or distributed preview workers.
- Enterprise authentication, RBAC, and distributed orchestration are not implemented.
- External authentication, hosted collaboration, remote Git push, RBAC enforcement, PostgreSQL/Redis/S3, and distributed workers require separate infrastructure.
- Project metrics are derived only from real persisted project records.
- Placeholder pages clearly state that later phases are not implemented.
