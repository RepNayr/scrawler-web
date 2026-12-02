# System Architecture

## Monorepo

- `apps/web`: React, TypeScript, Vite workspace UI
- `apps/api`: Fastify REST API
- `packages/shared`: shared TypeScript contracts

## Persistence

Phase 1 uses Node's built-in `node:sqlite` module behind a `Database` class. The class is an early persistence boundary that can later be replaced or adapted with PostgreSQL.

## API

- `GET /api/health`
- `GET /api/projects`
- `POST /api/projects`
- `GET /api/projects/:id`
- `DELETE /api/projects/:id`

## Security boundary

Project creation accepts only absolute HTTP or HTTPS URLs. Browser automation and server-side SSRF protections will be implemented before crawling is enabled.
