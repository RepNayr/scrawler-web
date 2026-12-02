# Security Model

## Implemented

- HTTP/HTTPS-only project target validation
- Server-side URL parsing
- Input length validation
- Local API binding by default
- CORS origin configuration
- No secret storage in source

## Required before crawling

- Robots and access-policy checks
- Public-network/SSRF destination enforcement
- Redirect revalidation
- Browser isolation
- Concurrency and timeout budgets
- Download restrictions
- Secret-safe error handling
