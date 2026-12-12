# Collab Desk

Outreach to bloggers without the manual routine: import contacts, collect stats, AI-personalised messages with automated fact-checking, follow-ups, and "who actually replies" analytics.

> Work in progress. See [PLAN.md](PLAN.md) for architecture and stages, [CHANGELOG.md](CHANGELOG.md) for progress.

## Run locally

Requires Node.js 22+.

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run dev
```

Tests: `npm test` · Types: `npm run typecheck` · Lint: `npm run lint`
