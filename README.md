# Collab Desk

Outreach to bloggers without the manual routine: import contacts, collect stats, AI-personalised messages with automated fact-checking, follow-ups, and "who actually replies" analytics.

[![CI](https://github.com/33baton4ika-collab/collab-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/33baton4ika-collab/collab-desk/actions/workflows/ci.yml)

**Live demo:** https://collab-desk-zeta.vercel.app (synthetic data; every visitor gets a private sandbox)

> Work in progress. See [PLAN.md](PLAN.md) for architecture and stages, [CHANGELOG.md](CHANGELOG.md) for progress.

## Run locally

Requires Node.js 22+.

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:seed      # synthetic demo workspace: 180 bloggers, 3 months of history
npm run dev
```

Locally the database is [PGlite](https://pglite.dev) (Postgres compiled to WASM) in `./.pglite`, so no account is needed. PGlite allows one process at a time: stop `npm run dev` before running `db:migrate` / `db:seed`.

Open http://localhost:3000: the first visit creates your own demo sandbox (a private copy of the synthetic dataset, ~1 s). Then try http://localhost:3000/import and click **Імпортувати приклад** to see validation and deduplication on a sample sheet with deliberate errors.

Tests: `npm test` · Types: `npm run typecheck` · Lint: `npm run lint`
