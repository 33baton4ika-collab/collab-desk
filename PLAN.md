# Collab Desk — план (согласован 2026-12-12)

## Принятые решения
- Интерфейс на **украинском**, README на английском.
- Аккаунты на старте: только GitHub. Остальные заводим по мере надобности (см. таблицу ниже).
- **Своего домена для Resend нет.** Тестовое письмо в демо работает только на адрес владельца аккаунта Resend; в UI это помечено честно. Если домен появится, это меняется одной переменной окружения.
- Google Sheets: пока нет ключа Google Cloud, таблица читается через публичный CSV-экспорт (нужен доступ «все, у кого есть ссылка»). С ключом `GOOGLE_API_KEY` используется Sheets API. Отчёт импорта пишет, какой путь сработал.
- Локальная разработка и тесты идут на **PGlite** (Postgres внутри процесса, без аккаунтов). Neon нужен только к первому деплою.

| Когда | Что завести | Платно? |
|---|---|---|
| Этап 0 | Node.js 22 LTS на маке | нет |
| Конец этапа 2 (первый деплой) | Vercel (вход через GitHub), Neon | нет |
| Этап 1 (импорт Sheets) / этап 6 | Google Cloud: API-ключ для Sheets и YouTube Data API | нет |
| Этап 3 | Anthropic API + лимит расходов в консоли | **да**, спрошу перед подключением |
| Этап 4 | Resend | нет |
| Этап 7 | Telegram-бот через @BotFather | нет |

## 1. Архитектура

```
                         ┌────────────────────────── Vercel (Next.js, App Router) ──────────────────────────┐
  Браузер ──────────────▶│  UI: дашборд, блогеры, очередь одобрения, аналитика, импорт                       │
  (демо-песочница        │  Route handlers:                                                                  │
   по cookie)            │   /api/import        CSV + Google Sheets API                                      │
                         │   /api/messages/*    генерация (Anthropic) → проверки → очередь → одобрение        │
                         │   /api/webhooks/resend   доставка/открытие/клик (проверка подписи Svix)            │
                         │   /api/webhooks/telegram бот (проверка secret_token)                               │
                         │   /api/cron/*        follow-up (ежедневно), YouTube-статы (еженедельно), чистка    │
                         └───────────────┬───────────────────────────────┬──────────────────────────────────┘
                                         │ Drizzle                       │
                                         ▼                               ▼
                               Postgres (Neon, free)          Resend · Anthropic · YouTube Data API · Telegram Bot API
                                         ▲
                                         │ пишет результат
                         ┌───────────────┴──────────────┐
                         │ GitHub Actions (cron + кнопка │  Playwright → t.me/s/<channel>
                         │ через workflow_dispatch)      │  паузы, ретраи, лог в job_runs
                         └───────────────────────────────┘
```

### Где я предлагаю отойти от исходного стека (с аргументами)

| Было | Предлагаю | Почему |
|---|---|---|
| Prisma **или** Drizzle | **Drizzle** | Нет бинарного движка → быстрее холодный старт на Vercel; аналитика — это много `GROUP BY`, в Drizzle они пишутся почти как SQL и типизированы. |
| Supabase **или** Neon | **Neon** | Нам нужен только Postgres. У Neon serverless-драйвер под Vercel и бесплатные ветки БД (удобно для e2e-тестов). Auth Supabase не нужен. |
| Railway **или** GH Actions для скрейпера | **GitHub Actions** | У Railway нет постоянного бесплатного тарифа. GH Actions бесплатен для публичного репо, cron есть из коробки, кнопка «обновить» = `workflow_dispatch` через GitHub API. |
| Playwright для Telegram | Оставляю Playwright, **но** парсер HTML — отдельный чистый модуль | `t.me/s/` рендерится на сервере, так что парсер можно тестировать на сохранённых HTML-фикстурах без браузера. Если Playwright окажется избыточным, переход на `fetch` — замена одного файла. |
| — | Vitest + Playwright e2e, **плюс CI** (lint, typecheck, тесты на каждый push) | Для портфолио зелёный бейдж CI — сильный сигнал. |

### Ограничения бесплатных тарифов, которые влияют на дизайн
- **Vercel Hobby cron**: не чаще 1 раза в день на задачу, точность ±1 час. Для ежедневного follow-up и еженедельной статистики хватает.
- **Resend free**: без **своего верифицированного домена** письма уходят только на email владельца аккаунта. Значит, для «пришли мне тестовое письмо» в демо нужен домен (подойдёт любой, даже дешёвый, или поддомен уже имеющегося). Иначе тестовое письмо в демо работает только на твой адрес. Плюс лимит 100 писем в день → rate limit на тестовые письма в демо (например, 3 в день на песочницу и на IP).
- **Отслеживание открытий** (пиксель) ненадёжно: Apple Mail Privacy Protection «открывает» всё подряд. В аналитике «открыто» будет помечено как ориентировочная метрика, а ответ — как главная.
- **Anthropic API платный** (бесплатного тарифа нет). Нужны: лимит генераций на песочницу в день, глобальный дневной лимит, лимит расходов в консоли Anthropic. В демо по умолчанию показываются заранее сгенерированные сообщения, а живая генерация идёт по кнопке. Подключаю только после твоего «да».
- **YouTube Data API**: 10 000 единиц квоты в день, `channels.list` стоит 1 единицу. Хватает с большим запасом.

## 2. Схема базы (Drizzle, Postgres)

Изоляция данных: у **каждой** таблицы есть `workspace_id`. Демо-песочница — это workspace с `kind = 'demo'`, привязанный к cookie посетителя. Копия демо-данных создаётся одним `INSERT … SELECT` из эталонного workspace (вместо отдельной схемы на посетителя: проще, дешевле, укладывается в 0,5 ГБ Neon). Песочницы, неактивные 7 дней, удаляются кроном.

```
workspaces        id, kind(demo|team|seed), name, settings jsonb (follow-up N дней, max 2,
                  стоп-лист, лимиты длины), created_at, last_seen_at
bloggers          id, workspace_id, name, handle, handle_norm, platform(telegram|youtube|instagram|tiktok),
                  profile_url, profile_url_norm, niche, email, contact_other, notes,
                  status(new|message_ready|sent|opened|replied|agreed|published|declined|no_response),
                  is_synthetic, created_at, updated_at
                  UNIQUE(workspace_id, platform, profile_url_norm), UNIQUE(workspace_id, platform, handle_norm)
blogger_stats     id, blogger_id, source(youtube_api|telegram_scrape|manual), subscribers, avg_views,
                  posts_per_week, recent_titles jsonb, status(ok|failed), error, fetched_at
status_history    id, blogger_id, from_status, to_status, actor(user|system|webhook|bot), at
                  → конверсии между этапами и время на этапе
import_batches    id, workspace_id, source(csv|sheets|sample), total, created, duplicates,
                  row_errors jsonb [{row:14, field:"profile_url", msg:"нет ссылки на профиль"}], at
templates         id, workspace_id, name, kind(initial|followup_1|followup_2), variant(A|B), subject, body, active
messages          id, workspace_id, blogger_id, template_id, variant, kind, subject, body, ai_part, model,
                  status(draft|needs_review|approved|rejected|sent|failed), review_reasons jsonb,
                  approved_at, sent_at, send_weekday, send_hour, provider_id, opened_at, clicked_at
message_checks    id, message_id, check(name_match|niche_match|placeholders|length|stoplist|ai_factcheck),
                  passed, detail, raw jsonb, at          ← раздел README «Где ИИ ошибался»
email_events      id, message_id, provider_event_id UNIQUE (идемпотентность вебхуков), type, payload, at
followup_tasks    id, workspace_id, blogger_id, due_date, step(1|2), state(pending|drafted|done|skipped)
reports           id, workspace_id, week_start, content jsonb, created_at
job_runs          id, job, workspace_id?, started_at, finished_at, ok, stats jsonb, error   ← наблюдаемость
telegram_links    chat_id, workspace_id, link_token, created_at
```

Для реального (не демо) использования есть workspace `team` с входом по magic-link (Auth.js + Resend). Это идёт в последний этап; если не нужно, можно ограничиться демо и одним защищённым паролем workspace.

## 3. Ключевые решения по логике

- **Нормализация и дедупликация**: приводим к нижнему регистру, убираем `www.`/`m.`, протокол, query/UTM, хвостовой `/`; `t.me/s/x` и `telegram.me/x` дают `t.me/x`; `youtube.com/@x`, `/c/x` и `/channel/ID` ведут к одному ключу там, где это возможно; ник без `@`. Совпадение по ссылке **или** по нику внутри платформы = дубль. В отчёте импорта: «создано 120, дублей 8 (строки 3, 17…), ошибок 2».
- **Проверка ИИ-сообщений** — конвейер чистых функций, у каждой результат `{passed, reason}`:
  имя и ник совпадают с карточкой → ниша упомянута верно → нет `{placeholder}` → длина в рамках → стоп-лист → второй проход ИИ (дешёвая модель с жёсткой JSON-схемой: «перечисли утверждения о блогере, которых нет в переданных данных»). Любой провал отправляет сообщение в `needs_review` с причинами. Отправка возможна только из статуса `approved`, и это проверяется в БД, а не только в UI.
- **Follow-up**: правило «нет ответа N дней после последнего касания → шаг 1, затем шаг 2, затем `no_response`». Чистая функция `nextFollowupAction(blogger, history, settings, today)`, полностью покрыта тестами (выходные, повторный запуск крона в тот же день, ответ после постановки в очередь).
- **Честная аналитика**: доля ответов с **интервалом Уилсона**; срезы с n < 20 отображаются серым с подписью «мало данных». Выводы в отчёте только при непересекающихся интервалах или после поправки на множественные сравнения (Бенджамини–Хохберг), потому что срезов много и ложные «закономерности» неизбежны.
- **Скоринг «кому писать первым»**: логистическая регрессия с L2-регуляризацией на признаках блогера (ниша, бакет аудитории, платформа, вовлечённость). Объяснение = вклад каждого признака (`коэф × значение`): «ниша beauty +0,4, 10–50k +0,6». День и час отправки — это не свойство блогера, поэтому они идут **отдельной рекомендацией «когда писать»** (лучший слот по данным), а не в скор. Модель обучается на данных workspace; пока данных мало, используются байесовские априорные оценки.
- **Метрика до/после**: каждое автоматизированное действие (найти и вписать статы, написать письмо, проверить ответ, напомнить, свести отчёт) пишется в лог; в README и на дашборде «действий автоматизировано × оценка ручного времени», где оценки явно указаны как допущения.

## 4. Демо-данные
- Детерминированный генератор (фиксированный seed): 180 вымышленных блогеров, 3 месяца истории, около 400 писем, события, ответы.
- Скрытые закономерности: микроблогеры (10–50k) отвечают примерно в 2 раза чаще; вторник и среда утром лучше выходных; шаблон B лучше A примерно на 6 п.п.; ниши различаются. Плюс шум, чтобы часть срезов честно получилась «недостаточно данных».
- Имена и ники явно вымышленные, email на `@example.com` (зарезервированный домен, письма туда никуда не уйдут), `is_synthetic = true`, баннер «Синтетические данные». Скрейпер и отправка **никогда** не запускаются для `is_synthetic`; в демо отправка идёт только на введённый посетителем адрес.
- Несколько заранее сгенерированных сообщений с реальными пойманными ошибками ИИ, чтобы очередь «на ручную проверку» не была пустой.

## 5. Структура репозитория
```
src/app/…              страницы и route handlers
src/db/schema.ts       схема Drizzle, миграции в drizzle/
src/lib/import/        парсинг CSV/Sheets, нормализация, дедуп, валидация (zod)
src/lib/messages/      генерация, проверки, ai-client
src/lib/followup/      правила
src/lib/analytics/     срезы, Уилсон, скоринг
src/lib/integrations/  resend, telegram, youtube, sheets (тонкие обёртки, мокаются в тестах)
worker/telegram/       Playwright-скрейпер + parser.ts + фикстуры HTML
scripts/seed-demo.ts   генератор демо
tests/ e2e/            Vitest и Playwright
.github/workflows/     ci.yml, telegram-stats.yml
```

## 6. Этапы (после каждого: работает, тесты зелёные, коммит, запись в CHANGELOG.md)

0. **Каркас**: git, Next.js + TS + Tailwind, Drizzle + Neon, ESLint, Vitest, CI, `.env.example`.
1. **База, импорт, дедуп, демо-данные**. Тесты: нормализация ссылок (около 30 кейсов), дедуп, ошибки по строкам, детерминированность сида.
2. **Дашборд: воронка + список блогеров** (фильтры, карточка, ручная смена статуса, история).
3. **ИИ-сообщения + проверки + очередь одобрения**. Тесты: каждая проверка на позитивных и негативных примерах, ИИ замокан.
4. **Отправка, вебхуки, follow-up**. Тесты: правила follow-up, идемпотентность вебхуков, «нельзя отправить неодобренное».
5. **Аналитика «кто отвечает» + скоринг + отчёт для руководителя**. Тест: на демо-данных модель находит заложенные закономерности.
6. **Сбор статистики**: YouTube API + Playwright Telegram в GH Actions; ручной ввод для Instagram и TikTok.
7. **Telegram-бот** (вебхук, `/today` `/stats` `/approve`, уведомления, привязка чата к workspace через deep-link).
8. **Демо-песочницы, сброс, тестовое письмо, e2e, README с GIF и схемой, полировка.**
