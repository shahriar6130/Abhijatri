# Abhijatri

Abhijatri is a Bangla-first, offline-ready travel companion for Bangladesh. It helps travelers discover destinations
through source-dated guides, real community experiences, transparent ratings, safety alerts, and contextual trip-cost
estimates—while downloadable travel packs keep essential information available even without internet.

## Current implementation

The first development slice is the review lifecycle: Guest submission, permanent offline-draft deduplication,
moderation, publication, stable feed pagination, Guest Feedback aggregation, receipt-based management, and withdrawal.

- [`Docs/Features/Reviews/Review.md`](Docs/Features/Reviews/Review.md): frozen review-system specification and acceptance rules.
- [`Docs/Decisions.md`](Docs/Decisions.md): implementation decisions made after specification freeze.
- [`backend/`](backend/): FastAPI modular monolith, PostgreSQL models, Alembic migration, and tests.
- [`frontend/`](frontend/): Vite + React 18 + TypeScript PWA with Tailwind CSS and modular API layer (`client.ts`,
  `health.ts`, `destinations.ts`, `reviews.ts`). Destination and Guest review screens use the live API; see
  [`Docs/Frontend/Frontend-Implemented.md`](Docs/Frontend/Frontend-Implemented.md).
- [`compose.yaml`](compose.yaml): local PostgreSQL service.

See [`backend/README.md`](backend/README.md) for local backend setup and [`frontend/`](frontend/) for client dev server
commands.

To catch the CI document check before pushing, run `sh .github/scripts/install-git-hooks.sh` once per clone.
The pre-push hook checks each committed snapshot being pushed, so commit any allowlist updates first. When adding a
PDF or Office document, review it for credentials and add its path to `ALLOWED_DOCUMENTS` in
[`check_committed_secrets.py`](.github/scripts/check_committed_secrets.py). CI remains the final check; local hooks
are per-clone and can be bypassed. If you already use custom Git hooks, the installer will explain how to keep them.

- [`Docs/Frontend/Design.md`](Docs/Frontend/Design.md): UI/UX design tokens, ColorHunt botanical sage & neon slate palettes, and
  typography specifications.

## Architecture and delivery

```text
React PWA (Vercel) -> HTTPS -> FastAPI (Railway) -> SQLAlchemy/Psycopg -> Supabase-managed PostgreSQL
```

- [`Docs/Architecture.md`](Docs/Architecture.md): system flow, modules, environments, environment variables.
- [`Docs/Frontend/UI-Architecture.md`](Docs/Frontend/UI-Architecture.md): bilingual information architecture, flows and component map
  (F03).
- [`Docs/Backend/Schema.md`](Docs/Backend/Schema.md): ERD and table catalogue.
- [`Docs/api/API.md`](Docs/api/API.md): versioned API contract and snapshot.
- [`Docs/Implemented.md`](Docs/Implemented.md): evidenced implementation status
  ([`Backend-Implemented.md`](Docs/Backend/Backend-Implemented.md), [`Frontend-Implemented.md`](Docs/Frontend/Frontend-Implemented.md)
  hold the detail).
- [`render.yaml`](render.yaml) and [`.github/workflows/ci.yml`](.github/workflows/ci.yml): deployment blueprint and CI.
