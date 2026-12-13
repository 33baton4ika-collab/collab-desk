# Collab Desk

[![CI](https://github.com/33baton4ika-collab/collab-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/33baton4ika-collab/collab-desk/actions/workflows/ci.yml)

**Live demo:** https://collab-desk-zeta.vercel.app — opens straight into a filled dashboard. Every visitor gets a private sandbox with 200 synthetic bloggers and three months of history; nothing you do there reaches a real person. UI language: Ukrainian.

Collab Desk is a working tool for a marketing team that negotiates collaborations with bloggers: it imports contacts without duplicates, collects channel stats, writes personalised first messages and follow-ups with AI **and checks them before a human approves**, tracks the funnel, and finds out who actually replies.

![Main flow: dashboard → blogger card → one-click message → approval queue → analytics](docs/demo.gif)

## The problem

A marketer finds bloggers by hand, writes to each one, checks a spreadsheet to see who answered, writes again a week later, and at the end of the week rebuilds a report for the manager. Hours every week go to routine, and the most useful question — *who replies, and why* — never gets a real answer because nobody has time to count.

| One outreach wave, 50 bloggers | Before (manual) | With Collab Desk |
|---|---|---|
| Find stats, fill the sheet, check duplicates | ~200 min | import + automatic stats |
| Write 50 personal letters, proofread | ~350 min | read and approve; fix flagged ones |
| Decide who needs a reminder, write ~60 reminders | ~300 min | daily queue, drafts prepared |
| Update statuses, build the weekly report | ~130 min | webhooks + one button |
| **Total** | **≈ 16 h** | **≈ 2–3 h** |

These are estimates from explicit per-action assumptions (`src/lib/analytics/effect.ts`), not measurements; the app shows the assumptions next to the result. The analytics page also counts the actions the system has actually done in your sandbox.

## What it does

- **Import** from CSV or Google Sheets with Ukrainian/Russian/English headers. Links are normalised (`t.me/s/x`, `telegram.me/x`, `www.`, UTM tags, `/@x/videos` …) so the same blogger never gets in twice. Bad rows don't abort the import: *“row 14: no profile link”*.
- **Stats**: YouTube via the official Data API; Telegram channels from the public `t.me/s/<channel>` preview with Playwright on a weekly GitHub Actions schedule (and an instant "refresh" button). Instagram and TikTok are **not** scraped (platform rules) — numbers are typed in. Every failed refresh is stored with a reason and shown on the dashboard.
- **AI letters with checks**: templates with variables + an AI-written personal line, then five rule checks and a second AI pass that hunts for invented facts. Anything flagged goes to manual review with the reason. **Nothing is sent without a human approving it.**
- **Sending** via Resend with idempotency keys, delivery/open/click webhooks (signature-checked), funnel statuses, one-click "replied".
- **Send in one click per channel**: next to each blogger sit their channels — email, the platform DM (Telegram, Instagram, TikTok), and any other contact such as a manager's Telegram. Clicking one writes the next letter if there is none yet (first letter → reminder 1 → reminder 2) and runs it through the same checks. Email opens a ready letter in the mail app, so you only press Send; for a DM the text is copied without the subject and trimmed by whole paragraphs to the platform's limit (Instagram: 1,000 characters), keeping the sign-off. A ✓ records "sent via this channel" and moves the funnel — that tick is the human approval. Flagged letters are never handed out, and a reminder is not offered before the quiet period ends.
- **Follow-ups**: no reply N days after the last touch → reminder (max 2) → "no response". A daily cron builds today's queue; reminders go through the same AI + checks + approval.
- **Analytics "who replies"** by niche, audience size, platform, template, weekday and time of day — with sample sizes and confidence intervals — plus an explainable "who to write first" score and a weekly report for a manager.
- **Telegram bot** (webhook): "blogger replied", a morning digest, `/today`, `/stats`, `/approve`.

## Architecture

```mermaid
flowchart LR
  subgraph Visitor
    B[Browser]
    TG[Telegram app]
  end
  subgraph Vercel["Vercel (Next.js 16, fra1)"]
    P[proxy.ts<br/>sandbox cookie, bot filter]
    UI[Pages + Server Actions]
    WH1[/api/webhooks/resend/]
    WH2[/api/webhooks/telegram/]
    CR[/api/cron/*<br/>follow-ups · cleanup · YouTube/]
  end
  DB[(Neon Postgres<br/>Frankfurt)]
  GH[GitHub Actions<br/>CI + e2e · weekly Playwright worker]
  GEM[Gemini API<br/>free tier]
  RS[Resend]
  YT[YouTube Data API]
  TME[t.me/s pages]
  BOT[Telegram Bot API]

  B --> P --> UI --> DB
  UI -- personal line + fact-check --> GEM
  UI -- send --> RS -- delivery events --> WH1 --> DB
  UI -- refresh --> YT
  UI -- refresh --> TME
  CR --> DB
  CR --> YT
  CR -- digest --> BOT
  TG --> BOT -- updates --> WH2 --> DB
  WH2 --> BOT
  GH -- headless Chromium --> TME
  GH --> DB
```

- **Data isolation**: every table carries `workspace_id`. A demo sandbox is a workspace bound to an httpOnly cookie; the dataset is generated deterministically and inserted with fresh ids (~5 MB per sandbox).
- **Demo safety**: crawlers, link previews, HEAD requests and prefetches get a static page instead of a sandbox; 30 new sandboxes per IP per hour (salted hash, never the raw IP), after which visitors from that address land in its newest sandbox instead of an error page; global cap with LRU eviction; a daily cron deletes sandboxes idle for 7 days.
- **Hard email guarantee**: a real email leaves only from a *team* workspace, to a non-synthetic blogger, at a non-`example.*` address. Demo sends are simulated and recorded.
- **Observability**: every cron/worker run is logged in `job_runs`; `/api/health` reports which integrations are configured (booleans only).

## Where the AI got it wrong — and how it's caught

AI is used for one thing only: a 1–2 sentence personal line inside a human-written template. Everything else (greeting, niche, brand, offer) is filled by code. Before a human sees a draft it goes through:

| Check | Kind | Catches |
|---|---|---|
| `name_match` | rule | wrong name in the greeting (with Ukrainian case forms: *Олено*, *Вікторії*), another person's name, another handle |
| `niche_match` | rule | "your niche «technology»" for a food blogger |
| `placeholders` | rule | `{name_short}`, `[name]`, `<name>`, `{{…}}` left in the text |
| `length` | rule | too long / too short (reminders have a lower minimum) |
| `stoplist` | rule | "guarantee", "100% reach", "free", "urgent"… |
| `ai_factcheck` | second AI pass | statements about the blogger that the data does not support |

Anything flagged goes to manual review with the reason; "approve all" never touches flagged drafts. If the fact-check itself cannot run (quota, timeout), the draft goes to a human instead of passing silently.

**Real examples** (free `gemini-flash-lite-latest`, full log in [docs/ai-review-log.md](docs/ai-review-log.md)). In a run of 24 drafts — half of the bloggers had no stats at all — 2 were caught, both evaluative claims the model had no data for:

| AI wrote | Caught by | Why |
|---|---|---|
| «…помітили високу активність аудиторії у ваших публікаціях» (*noticed high audience activity in your posts*) | `ai_factcheck` | no engagement data for this blogger |
| «Ваша аудиторія та активність повністю відповідають нашим цінностям» (*your audience fully matches our values*) | `ai_factcheck` | nothing in the data supports it |
| planted test: «Вражає, як ви зібрали 500 тисяч підписників… ваш ролик про Японію» | `ai_factcheck` | "data says 23 400 subscribers"; "no video about Japan in the data" — the real recent post was confirmed |

**What it does not catch — and why a human still approves every letter:**

- **The fact-checker is inconsistent.** In an earlier run it *accepted* the very same kind of claim («висока активність аудиторії у TikTok») that it later rejected. A second AI pass lowers the error rate; it does not remove it.
- **Language errors.** One AI line contained the typo «викликаєа»; no check flagged it.
- **Generic text.** The prompt asks to quote a recent post; the model often ignored it and wrote a bland line. That is not "wrong", so nothing flags it — it is just a worse letter.
- **Free-tier limits.** The free Gemini tier rate-limits per minute; when it answers 429, the draft is assembled without AI and the UI says so, instead of failing.

Earlier, while building the checks, the tests caught the checks' own mistakes: the "another person's name" rule fired on *Вікторія* because it starts with *Віктор*; "Добрий день! Пишу…" was read as a greeting to someone named «Пишу»; a minimum length meant for first letters sent every short reminder to manual review. All three are covered by regression tests now.

## Statistical honesty

Outreach data is small and noisy, so the analytics are deliberately conservative:

- **Wilson intervals** for every reply rate (a ±2σ interval breaks on small samples); groups with fewer than 20 letters are drawn hollow and never used for conclusions.
- **Only mature letters** are analysed: a letter sent yesterday hasn't "failed to get a reply" yet. Before this fix, a few fresh sends dragged every rate down and hid real patterns — the bug was found in the browser, not by a test.
- **Confirmatory vs exploratory**: the template A/B test is a question asked in advance and is tested on its own (α = 0.05). Every other slice is exploration — compared with the rest and filtered with **Benjamini–Hochberg** (FDR 10%), because scanning dozens of slices guarantees false patterns.
- **Best send time** is chosen by the *lower* bound of its interval: the slot we're confident in, not the luckiest one.
- **Scoring** is an L2-regularised logistic regression on the blogger's own properties (niche, audience size, platform) with per-feature explanations; its cross-validated AUC is shown in the UI (≈ 0.7 on the demo — better than chance, far from magic). Send day/time is not a property of the blogger, so it's a separate recommendation.
- The demo data has planted patterns (micro-bloggers reply more, template B beats A, Tuesday/Wednesday mornings work, weekends don't) and the analytics rediscovers them. How reliably is itself a finding: in a first version (150 contacts, weaker effects) the analytics almost never confirmed two patterns at once, and with some seeds template A beat B by chance. The final demo has 170 contacts and stronger effects; across random seeds 1–40 the micro-blogger effect was confirmed in 32, template B in 20, both in 14, and the score reached AUC ≥ 0.6 in 27. The demo uses seed 1 — no seed picking. Small outreach samples really are this noisy, which is why the app shows intervals instead of a leaderboard.
- **Determinism bug worth knowing about:** the demo once differed between my machine and Vercel. A `sort(() => rng() - 0.5)` shuffle consumed the seeded random stream a different number of times on a different Node version. It is now a Fisher–Yates shuffle with a fixed number of draws, and the demo is generated for a fixed anchor date and moved by whole weeks, so weekdays (and therefore outcomes) never depend on the visit date.

## What I tried and what I kept

| Decision | Tried / considered | Kept, and why |
|---|---|---|
| ORM | Prisma vs Drizzle | **Drizzle**: no binary engine on serverless, analytics are `GROUP BY`-heavy SQL. |
| Database | Supabase vs Neon | **Neon** (Postgres only needed), **PGlite** locally and in tests: real Postgres in-process, no accounts, fast CI. |
| AI provider | Anthropic API (paid) | **Gemini free tier** behind a swappable provider, with a **no-AI mode** when there is no key or the quota runs out. The project has a no-paid-services rule. |
| Gemini endpoint | `generateContent` | **Interactions API**: `generateContent` answered 404 for the new `AQ.` keys; found by a live request. `store: false` so prompts are not kept. |
| Telegram "refresh" button | triggering the Playwright worker via `workflow_dispatch` | **plain HTTP fetch**: `t.me/s` is server-rendered, so the result is instant and no extra GitHub token is needed. Playwright stays for the scheduled batch. |
| Scraper host | Railway | **GitHub Actions**: free for public repos, cron built in. |
| Reports | AI-written summary | **Text built from computed facts only** — a manager report must not be able to invent a number. |
| Open tracking | Resend open/click events | Works only on a verified own domain; the demo uses synthetic opens and the UI marks "opened" as approximate. |
| Email from the demo | send to the visitor's address | Without an own domain Resend delivers only to the account owner; the app explains this instead of failing silently. |

The full history — every stage, what broke and how it was fixed — is in [CHANGELOG.md](CHANGELOG.md) (in Ukrainian).

## Run locally

Requires Node.js 22+.

```bash
npm install
cp .env.example .env      # works as is: embedded Postgres, no AI, no email
npm run db:migrate
npm run dev               # http://localhost:3000 — the first visit creates a sandbox
```

Optional integrations (all have free tiers) are described in `.env.example`: Neon, Gemini, Resend, YouTube Data API, Telegram bot. Without them the app still works: no-AI letters, simulated sending, manual stats.

PGlite allows one process at a time: stop `npm run dev` before `npm run db:migrate`.

## Tests

```bash
npm test            # 270 unit/integration tests (Vitest, real Postgres via PGlite)
npm run test:e2e    # 7 Playwright end-to-end tests on a production build
npm run typecheck && npm run lint
```

CI runs all of them on every push. Telegram's markup is verified against a real `t.me/s` page; the committed fixtures are synthetic.

## Known limitations

- Real open/click tracking needs a verified sending domain.
- The free Gemini tier has per-minute and daily limits (the app caps usage per sandbox and globally and falls back to no-AI text) and, on the free tier, Google may use prompts to improve its products — fine for synthetic data, a consideration for real blogger data.
- The fact-checker does not catch evaluative claims or language errors (see above).
- Real-team mode (`workspace.kind = "team"`) exists in the data model and in the sending rules, but sign-in for a real team is not built: the public site is the demo.
