# Known Limitations

## Asset discovery and archive

- Extraction is bounded, not exhaustive. Pages are limited by configured page/depth, per-page asset count, byte budgets, scroll steps, interaction count, and exploration time. Dynamic URLs, runtime-generated resources, API state, and resources revealed beyond these limits may be missed.
- Discovery covers source HTML, settled DOM, CSS/CSSOM, JavaScript references, browser observations, Performance entries, scrolling, and conservative same-origin interactions. Cross-origin stylesheets that cannot be read are reported; `CrawledPage.discoveryLimitsReached` and interaction metadata exist but are not surfaced in the asset UI.
- `data:` and `blob:` URLs are not normalized into downloadable inventory entries. Unknown types can be recorded but are marked skipped instead of archived as binary data.
- Image dimensions are extracted for selected PNG/JPEG/GIF/WebP formats only. Video/audio duration, full font metadata, and several other type-specific fields are not extracted.
- Content-hash duplicates are reported, but distinct URLs are downloaded and stored separately before the hash is known; their files/bytes are not deduplicated.
- The API exposes source-page and discovery-method arrays, but the UI does not yet display complete asset details. Archive member paths are computed during ZIP generation and are not persisted to the inventory row.
- Asset requests run sequentially within a page. Defaults are 500 discovered assets per page, 100 MiB per file, 1 GiB per crawl, a 5-minute per-resource timeout, and two exponential-backoff retries. Large or slow resources may be skipped or fail within those budgets.
- Crawls wait for common loading indicators and a bounded settle period. The captured settled DOM may show the page after entrance/loading animations, not replay them.
- ZIPs are not guaranteed offline-ready mirrors. Authenticated content, server-rendered route data, browser storage, DRM-protected media, canvas/WebGL source assets, temporary runtime resources, inaccessible stylesheets, and unsupported/blocked resources may be absent.
- ZIP pages retain URL-shaped paths and the root `index.html` is the crawl's starting page, including after redirect. Serve the extracted folder over HTTP rather than `file://`.

## UI and workflow

- The inventory is an inline panel for a selected crawl run, not the required Project Detail Assets tab/page.
- Asset list filtering is limited to category and download status. Sorting, MIME/source-page filters, expandable rows, a detail drawer, and safe image/media previews are not implemented.
- The current summary omits individual failed/skipped/blocked/pending counts and does not explain exploration coverage or missing metadata.
- The full graphite-monochrome redesign is incomplete: blue/purple accents, a decorative logo icon, global search, legacy navigation, and unsupported topbar controls remain. Project detail still stacks features instead of using the specified tabs.
- The Studio remains a functional text-area editor, not the requested full IDE workspace; the right panel disappears at narrower widths instead of becoming collapsible.
- Activity is an explicit placeholder. Some shell actions (workspace picker, account menu, and “Live”) do not perform a useful action.

## Security and deployment

- SQLite and artifacts are local and intended for single-user development; distributed/multi-user deployment needs separate infrastructure and authentication.
- `robots.txt` and sitemap fetches validate their initial URL but currently follow native-fetch redirects without validating the redirect destination. DNS is resolved before requests but is not pinned to the actual connection, so DNS rebinding cannot be ruled out.
- No hosted collaboration, remote Git push, RBAC, distributed workers, or external object storage is implemented.
