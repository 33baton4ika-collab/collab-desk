# Changelog

## Етап 0 — каркас (2026-12-12)

**Зроблено**
- Next.js 16 (App Router) + TypeScript + Tailwind 4, інтерфейс українською (`lang="uk"`, шрифти з кирилицею).
- Схема БД на Drizzle: 13 таблиць (workspaces, bloggers, blogger_stats, status_history, import_batches, templates, messages, message_checks, email_events, followup_tasks, reports, job_runs, telegram_links). Ізоляція даних через `workspace_id`; унікальність блогера в межах workspace забезпечена індексами в БД.
- Один клієнт БД для двох драйверів: PGlite (локально і в тестах, без акаунтів) і Neon serverless (продакшн, з підтримкою транзакцій).
- Vitest + перший тест схеми, CI у GitHub Actions: lint, typecheck, тести, build.

**Що зламалось і як полагодили**
- `tsc` не бачив глобальний тип `LayoutProps`: у Next 16 типи маршрутів генеруються. `typecheck` тепер спершу запускає `next typegen`.
- Vitest попереджав про ESM-конфіг, що завантажувався як CommonJS. Конфіг перейменовано на `vitest.config.mts`.
- Шрифт Geist зі стартового шаблону не підтримує кирилицю. Замінено на Inter і JetBrains Mono з підмножиною `cyrillic`.
