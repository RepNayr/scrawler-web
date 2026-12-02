# Known Limitations

- SQLite is local and unsuitable for distributed or multi-user deployments.
- Phase 2 crawls are limited to same-origin links, configured page/depth budgets, and public HTTP(S) destinations.
- Robots.txt and sitemap handling are intentionally basic: wildcard-only rules and same-origin sitemap URLs are supported.
- Crawl archives preserve URL-shaped page and asset folders, rewrite known HTML/CSS/JavaScript references to local files, and include a top-level index for browsing captured pages. Settled browser DOM is preferred over the initial HTML response, so loading/entrance animations are captured after they complete rather than replayed.
- Crawls wait for page load/network idle, common loader and progress indicators to disappear for up to 15 seconds, scroll through lazy-loaded content, then wait a configurable 0–10 seconds (`CRAWLER_SETTLE_DELAY_MS`, default 3 seconds).
- Up to 400 assets per page are followed, including CSS imports/URLs, JavaScript module imports, and HLS/DASH manifest references. Ordinary assets are limited to 20 MB each, media to 100 MB each, and all downloads to 250 MB per crawl.
- Downloads are restricted to public HTTP(S) URLs and supported static resource types; media only revealed after interaction or beyond the bounded scroll may be missed.
- ZIPs are not guaranteed offline-ready mirrors: authenticated content, dynamic API or server-rendered route data (including framework-specific payloads), browser storage, DRM-protected media, and resources that fail safety/type/size checks are not included.
- Reconstruction and Studio are local implementations and do not provide hosted collaboration or distributed preview workers.
- Enterprise authentication, RBAC, and distributed orchestration are not implemented.
- External authentication, hosted collaboration, remote Git push, RBAC enforcement, PostgreSQL/Redis/S3, and distributed workers require separate infrastructure.
- Project metrics are derived only from real persisted project records.
- Placeholder pages clearly state that later phases are not implemented.
