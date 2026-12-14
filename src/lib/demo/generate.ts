import type {
  BloggerStatus,
  Platform,
  ReviewReason,
  bloggerStats,
  contactLog,
  bloggers,
  deals,
  emailEvents,
  followupTasks,
  messageChecks,
  messages,
  statusHistory,
  templates,
} from "@/db/schema";
import { DEFAULT_WORKSPACE_SETTINGS, type WorkspaceSettings } from "@/db/schema";
import { DAY_MS, addDays, fromZoned, isoDay, zonedParts } from "@/lib/time";
import { promoCodeFor } from "@/lib/deals/math";
import {
  DEMO_BRAND,
  FIRST_NAMES,
  LAST_NAMES,
  surnameFor,
  sizeBucket,
  NICHES,
  SIZE_BUCKETS,
  TEMPLATES,
  fill,
  personalLine,
  type Niche,
  type SizeBucket,
} from "./content";
import { Rng } from "./rng";

/**
 * Synthetic demo data with HIDDEN PATTERNS, so the analytics in stage 5 has something real to find.
 * The "true" reply model (logit scale) is below; analytics never reads these constants,
 * it must rediscover them from the generated outcomes.
 */
export const HIDDEN_MODEL = {
  base: -2.6,
  size: { nano: 0.3, micro: 1.1, mid: 0, macro: -0.8, mega: -1.4 } satisfies Record<SizeBucket, number>,
  niche: {
    beauty: 0.3, food: 0.2, tech: -0.25, parenting: 0.4, travel: 0.1,
    fitness: 0.1, finance: -0.45, gaming: 0, books: 0.3, education: 0.15,
  } as Record<string, number>,
  platform: { telegram: 0.2, youtube: -0.1, instagram: 0, tiktok: -0.2 } satisfies Record<Platform, number>,
  variantB: 0.75,
  /** Tue/Wed 8:00–11:59 is the sweet spot, weekends are bad */
  tueWedMorning: 0.7,
  weekend: -0.7,
  followupFactor: [1, 0.55, 0.4],
} as const;

export const DEMO_SETTINGS: WorkspaceSettings = {
  ...DEFAULT_WORKSPACE_SETTINGS,
  stoplist: ["гарантуємо", "100% охоплення", "безкоштовно", "терміново"],
};

type Ins<T extends { $inferInsert: unknown }> = T["$inferInsert"];
export type DemoData = {
  templates: Ins<typeof templates>[];
  bloggers: Ins<typeof bloggers>[];
  stats: Ins<typeof bloggerStats>[];
  history: Ins<typeof statusHistory>[];
  messages: Ins<typeof messages>[];
  checks: Ins<typeof messageChecks>[];
  events: Ins<typeof emailEvents>[];
  followups: Ins<typeof followupTasks>[];
  contacts: Ins<typeof contactLog>[];
  deals: Ins<typeof deals>[];
};

const CONTACTED = 170;
const TOTAL = 200;
const FOLLOWUP_DAYS = DEMO_SETTINGS.followupAfterDays;
const TZ = DEMO_SETTINGS.timezone;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

const HOURS: [number, number][] = [
  [8, 6], [9, 12], [10, 12], [11, 9], [12, 5], [13, 7], [14, 8], [15, 8], [16, 7], [17, 6],
  [18, 4], [19, 5], [20, 5], [21, 3],
];

function profileUrl(platform: Platform, handle: string) {
  return {
    telegram: `https://t.me/${handle}`,
    youtube: `https://youtube.com/@${handle}`,
    instagram: `https://instagram.com/${handle}`,
    tiktok: `https://tiktok.com/@${handle}`,
  }[platform];
}

const VIEW_RATIO: Record<Platform, [number, number]> = {
  telegram: [0.15, 0.45], youtube: [0.05, 0.3], instagram: [0.03, 0.12], tiktok: [0.1, 0.6],
};

export function replyLogit(f: {
  bucket: SizeBucket; niche: string; platform: Platform; variant: "A" | "B"; weekday: number; hour: number;
}): number {
  const m = HIDDEN_MODEL;
  let x = m.base + m.size[f.bucket] + (m.niche[f.niche] ?? 0) + m.platform[f.platform];
  if (f.variant === "B") x += m.variantB;
  if ((f.weekday === 1 || f.weekday === 2) && f.hour >= 8 && f.hour < 12) x += m.tueWedMorning;
  if (f.weekday >= 5) x += m.weekend;
  return x;
}

/**
 * Seed 1, i.e. no seed picking. With 170 contacted bloggers (~150 analysable letters) sampling noise
 * is still large: across seeds 1–40 the analytics confirmed the micro-blogger effect in 32, the
 * template B effect in 20 and both in 14 (an earlier, smaller and weaker demo almost never showed both).
 * The planted effects in HIDDEN_MODEL are the same for every seed.
 */
export const DEMO_SEED = 1;

export function generateDemo({ seed = DEMO_SEED, now, workspaceId }: { seed?: number; now: Date; workspaceId: string }): DemoData {
  const rng = new Rng(seed);
  const out: DemoData = { templates: [], bloggers: [], stats: [], history: [], messages: [], checks: [], events: [], followups: [], contacts: [], deals: [] };

  const tpl = TEMPLATES.map((t) => ({ ...t, id: rng.uuid() }));
  out.templates = tpl.map((t) => ({
    id: t.id, workspaceId, name: t.name, kind: t.kind, variant: t.variant, subject: t.subject, body: t.body,
    createdAt: addDays(now, -110),
  }));
  const findTpl = (kind: string, variant: "A" | "B") => tpl.find((t) => t.kind === kind && t.variant === variant)!;

  const sendTimeOn = (day: Date) => {
    const p = zonedParts(day, TZ);
    return fromZoned(p.year, p.month, p.day, rng.weighted(HOURS), rng.int(0, 59), TZ);
  };
  // The team has a habit of sending first messages on Tue/Wed mornings, which also gives the
  // analytics enough samples in that slot to tell signal from noise.
  const firstSendTime = (day: Date) => {
    if (!rng.chance(0.3)) return sendTimeOn(day);
    const p = zonedParts(day, TZ);
    const back = (p.weekday - rng.pick([1, 2]) + 7) % 7;
    const d = zonedParts(addDays(day, -back), TZ);
    return fromZoned(d.year, d.month, d.day, rng.int(8, 11), rng.int(0, 59), TZ);
  };

  // pick which uncontacted bloggers get drafts, deterministic
  const failureKinds = ["ai_invented_fact", "wrong_niche", "placeholder", "name_mismatch", "stoplist", "too_long", "ai_invented_number", "ai_wrong_platform"] as const;

  for (let i = 0; i < TOTAL; i++) {
    const [firstName, slug] = rng.pick(FIRST_NAMES);
    const name = `${firstName} ${surnameFor(firstName, rng.pick(LAST_NAMES))}`;
    const platform = rng.weighted<Platform>([["telegram", 35], ["youtube", 25], ["instagram", 25], ["tiktok", 15]]);
    const niche = rng.pick(NICHES);
    const bucket = rng.weighted<SizeBucket>([["nano", 20], ["micro", 35], ["mid", 25], ["macro", 14], ["mega", 6]]);
    const b = SIZE_BUCKETS.find((x) => x.key === bucket)!;
    const subscribers = rng.logUniform(b.min, b.max - 1);
    const handle = `demo_${slug}_${niche.key}_${i + 1}`;
    const bloggerId = rng.uuid();
    const contacted = i < CONTACTED;
    const createdAt = contacted ? addDays(now, -rng.int(100, 108)) : addDays(now, -rng.int(1, 20));

    out.bloggers.push({
      id: bloggerId, workspaceId, name, handle, handleNorm: handle, platform,
      profileUrl: profileUrl(platform, handle), profileUrlNorm: profileUrl(platform, handle).replace("https://", ""),
      niche: niche.key, email: `${handle}@example.com`, contactOther: null,
      notes: "Синтетичний демо-профіль", isSynthetic: true, createdAt, updatedAt: createdAt,
    });

    // --- stats ---
    const [lo, hi] = VIEW_RATIO[platform];
    const recent = rng.shuffle(niche.recent).slice(0, 2);
    const source = platform === "youtube" ? "youtube_api" : platform === "telegram" ? "telegram_scrape" : "manual";
    out.stats.push({
      id: rng.uuid(), bloggerId, source, status: "ok", subscribers,
      avgViews: Math.round(subscribers * (lo + rng.next() * (hi - lo))),
      postsPerWeek: Math.round((0.5 + rng.next() * 8) * 10) / 10,
      recentTitles: source === "manual" ? null : recent,
      fetchedAt: addDays(now, -rng.int(2, 8)),
    });
    const history: { to: BloggerStatus; at: Date; actor: "user" | "system" | "webhook" }[] = [{ to: "new", at: createdAt, actor: "user" }];
    const push = (to: BloggerStatus, at: Date, actor: "user" | "system" | "webhook") => history.push({ to, at, actor });

    if (contacted) {
      const variant = rng.chance(0.5) ? "A" : "B";
      let t = firstSendTime(addDays(now, -rng.int(4, 88)));
      push("message_ready", new Date(t.getTime() - rng.int(1, 20) * 3_600_000), "system");

      let replied: Date | null = null;
      let opened = false;
      for (let step = 0; step < 3; step++) {
        const kind = (["initial", "followup_1", "followup_2"] as const)[step];
        const zp = zonedParts(t, TZ);
        const template = findTpl(kind, variant);
        const recentTitle = recent[step % recent.length];
        const personal = step === 2 ? "" : personalLine(niche.label, recentTitle, step > 0);
        const vars = { name: firstName, niche: niche.label, brand: DEMO_BRAND, personal };
        const msgId = rng.uuid();
        const providerId = `demo_${rng.uuid()}`;
        out.messages.push({
          id: msgId, workspaceId, bloggerId, templateId: template.id, variant, kind,
          subject: fill(template.subject, vars), body: fill(template.body, vars).replace(/ {2,}/g, " ").trim(),
          aiPart: personal || null, model: "demo-synthetic", status: "sent",
          approvedAt: new Date(t.getTime() - 30 * 60_000), sentAt: t, sendWeekday: zp.weekday, sendHour: zp.hour,
          providerId, createdAt: new Date(t.getTime() - 3_600_000),
        });
        if (step === 0) push("sent", t, "system");
        out.events.push({ messageId: msgId, providerEventId: `${providerId}_sent`, type: "sent", at: t });
        out.events.push({ messageId: msgId, providerEventId: `${providerId}_delivered`, type: "delivered", at: new Date(t.getTime() + 20_000) });

        const p = sigmoid(replyLogit({ bucket, niche: niche.key, platform, variant, weekday: zp.weekday, hour: zp.hour })) * HIDDEN_MODEL.followupFactor[step];
        const willReply = rng.chance(p);
        // opens are noisy (Apple MPP etc.) and only loosely related to replies
        if (willReply || rng.chance(0.45)) {
          const openAt = new Date(t.getTime() + rng.int(5, 1800) * 60_000);
          if (openAt < now) {
            const m = out.messages[out.messages.length - 1];
            m.openedAt = openAt;
            out.events.push({ messageId: msgId, providerEventId: `${providerId}_opened`, type: "opened", at: openAt });
            if (rng.chance(0.2)) {
              m.clickedAt = new Date(openAt.getTime() + 60_000);
              out.events.push({ messageId: msgId, providerEventId: `${providerId}_clicked`, type: "clicked", at: m.clickedAt });
            }
            if (!opened) push("opened", openAt, "webhook");
            opened = true;
          }
        }
        if (willReply) {
          const at = new Date(t.getTime() + rng.int(3, 120) * 3_600_000);
          if (at < now) {
            replied = at;
            break;
          }
        }
        if (step === 2) {
          const giveUp = addDays(t, FOLLOWUP_DAYS);
          if (giveUp < now) push("no_response", giveUp, "system");
          break;
        }
        const due = addDays(t, FOLLOWUP_DAYS);
        if (due > now) break; // still waiting
        if (now.getTime() - due.getTime() < 2 * DAY_MS) {
          // due now: lands in today's follow-up queue, not sent yet
          out.followups.push({ workspaceId, bloggerId, step: step + 1, dueDate: isoDay(now, TZ), state: "pending", createdAt: due });
          break;
        }
        t = sendTimeOn(due);
      }

      if (replied) {
        // reply is ordered after the last open; push() keeps chronological order by sorting below
        push("replied", replied, "user");
        const decideAt = new Date(replied.getTime() + rng.int(1, 4) * DAY_MS);
        if (decideAt < now) {
          const outcome = rng.weighted<"agreed" | "declined" | "pending">([["agreed", 45], ["declined", 35], ["pending", 20]]);
          if (outcome !== "pending") push(outcome, decideAt, "user");
          if (outcome === "agreed") {
            const pubAt = addDays(decideAt, rng.int(10, 25));
            if (pubAt < now && rng.chance(0.65)) push("published", pubAt, "user");
          }
        }
      }
    } else {
      const k = i - CONTACTED;
      if (k >= 12) {
        // drafts: 10 passed auto-checks and wait for approval, 8 were caught by checks
        const variant = rng.chance(0.5) ? "A" : "B";
        const template = findTpl("initial", variant);
        const draftAt = addDays(now, -rng.int(0, 1));
        const failure = k >= 22 ? failureKinds[k - 22] : null;
        const msg = draftMessage({ firstName, niche, recent: recent[0], subscribers, platform, failure, template });
        const msgId = rng.uuid();
        out.messages.push({
          id: msgId, workspaceId, bloggerId, templateId: template.id, variant, kind: "initial",
          subject: msg.subject, body: msg.body, aiPart: msg.aiPart, model: "demo-synthetic",
          status: failure ? "needs_review" : "draft", reviewReasons: msg.reasons, createdAt: draftAt,
        });
        for (const c of msg.checks) out.checks.push({ messageId: msgId, ...c, at: draftAt });
        push("message_ready", draftAt, "system");
      }
    }

    history.sort((a, b) => a.at.getTime() - b.at.getTime());
    // an open tracked after the reply does not move the blogger back in the funnel
    const firstReply = history.find((h) => h.to === "replied")?.at;
    if (firstReply) {
      for (let j = history.length - 1; j >= 0; j--) {
        if (history[j].to === "opened" && history[j].at > firstReply) history.splice(j, 1);
      }
    }
    let prev: BloggerStatus | null = null;
    for (const h of history) {
      out.history.push({ id: rng.uuid(), bloggerId, fromStatus: prev, toStatus: h.to, actor: h.actor, at: h.at });
      prev = h.to;
    }
    const blogger = out.bloggers[out.bloggers.length - 1];
    blogger.status = prev!;
    blogger.updatedAt = history[history.length - 1].at;
  }
  out.contacts = contactNotes(out, seed);
  out.deals = demoDeals(out, seed);
  return out;
}

type CheckRow = { check: ReviewReason["check"]; passed: boolean; detail: string | null };

/** Draft messages, including realistic AI mistakes that the checks catch. */
function draftMessage(o: {
  firstName: string; niche: Niche; recent: string; subscribers: number; platform: Platform;
  failure: string | null; template: { subject: string; body: string };
}) {
  let aiPart = personalLine(o.niche.label, o.recent, false);
  let name = o.firstName;
  let nicheLabel = o.niche.label;
  let bodyTemplate = o.template.body;
  const fail: Partial<Record<ReviewReason["check"], string>> = {};

  switch (o.failure) {
    case "ai_invented_fact":
      aiPart = "Ваш недавній ролик про поїздку до Японії зібрав чудові відгуки!";
      fail.ai_factcheck = "згадано ролик про Японію: у даних блогера такого матеріалу немає";
      break;
    case "wrong_niche": {
      const other = NICHES.find((n) => n.key !== o.niche.key && n.key !== "beauty") ?? NICHES[0];
      nicheLabel = other.label;
      fail.niche_match = `у листі ніша «${other.label}», а в картці «${o.niche.label}»`;
      break;
    }
    case "placeholder":
      bodyTemplate = bodyTemplate.replace("{personal}", "{personal} Чекаємо на відповідь, {name_short}!");
      fail.placeholders = "залишився незаповнений плейсхолдер {name_short}";
      break;
    case "name_mismatch":
      name = o.firstName === "Олена" ? "Ірина" : "Олена";
      fail.name_match = `звертання «${name}», а в картці «${o.firstName}»`;
      break;
    case "stoplist":
      aiPart += " Гарантуємо 100% охоплення вашої аудиторії!";
      fail.stoplist = "знайдено фрази зі стоп-листа: «гарантуємо», «100% охоплення»";
      break;
    case "too_long":
      aiPart = Array(10).fill(aiPart + " Ми давно стежимо за вашою творчістю і щиро захоплюємося тим, як ви працюєте з аудиторією.").join(" ");
      fail.length = "лист задовгий: понад 1500 символів";
      break;
    case "ai_invented_number":
      aiPart = `Вражає, як ви зібрали 500 тисяч підписників! ${aiPart}`;
      fail.ai_factcheck = `згадано «500 тисяч підписників», а в даних ${o.subscribers.toLocaleString("uk-UA")}`;
      break;
    case "ai_wrong_platform":
      if (o.platform !== "youtube") {
        aiPart = `Дуже подобається ваш YouTube-канал. ${aiPart}`;
        fail.ai_factcheck = `згадано YouTube-канал, а блогер веде ${o.platform}`;
      } else {
        aiPart = `Дуже подобається ваш Telegram-канал. ${aiPart}`;
        fail.ai_factcheck = "згадано Telegram-канал, а блогер веде YouTube";
      }
      break;
  }

  const vars = { name, niche: nicheLabel, brand: DEMO_BRAND, personal: aiPart };
  const checks: CheckRow[] = (["name_match", "niche_match", "placeholders", "length", "stoplist", "ai_factcheck"] as const).map((c) => ({
    check: c,
    passed: !fail[c],
    detail: fail[c] ?? null,
  }));
  return {
    subject: fill(o.template.subject, vars),
    body: fill(bodyTemplate, vars),
    aiPart,
    checks,
    reasons: checks.filter((c) => !c.passed).map((c) => ({ check: c.check, message: c.detail! })),
  };
}

/**
 * The demo is generated for a fixed anchor date and then moved forward by WHOLE WEEKS.
 * Generating "relative to today" would change every send's weekday, and with it the random
 * outcomes: the planted patterns (and the tests that check them) would hold on one day and not
 * on the next. Whole-week shifts keep weekdays, outcomes and all relative timings identical.
 */
const NOTES = {
  replied: [
    ["email", "Відповіла на лист: цікаво, просить бриф і орієнтовний бюджет.", "Надіслати бриф до п’ятниці"],
    ["telegram", "Написав у Telegram: готовий обговорити, питає про дедлайн.", "Узгодити дати"],
    ["email", "Відповідь від менеджера блогера: працюють тільки з фіксованим гонораром.", "Порахувати бюджет"],
    ["call", "Короткий дзвінок: подобається продукт, хоче спершу спробувати.", "Відправити зразок"],
  ],
  agreed: [
    ["meeting", "Узгодили формат: одна інтеграція у відео, 60–90 секунд, без сценарію з нашого боку.", "Підписати договір"],
    ["email", "Погодили гонорар і дату виходу, договір надіслано.", "Чекати підписаний договір"],
    ["telegram", "Домовились про сторіс-серію з трьох частин.", "Передати промокод"],
  ],
  published: [
    ["email", "Інтеграція вийшла, посилання збережено. Перші дні: охоплення в нормі.", "Зібрати статистику через тиждень"],
    ["telegram", "Пост опубліковано, блогер скинув скрін охоплень.", "Оплатити рахунок"],
  ],
  declined: [
    ["email", "Ввічлива відмова: зараз не беруть рекламу в цій категорії.", null],
    ["telegram", "Відмовився: календар зайнятий до весни.", "Повернутися навесні"],
  ],
} as const;

/**
 * CRM-style notes for bloggers past "replied". A separate random stream, so adding notes
 * never changes the people, letters or outcomes generated above.
 */
function contactNotes(d: DemoData, seed: number): DemoData["contacts"] {
  const rng = new Rng(seed + 7919);
  const out: DemoData["contacts"] = [];
  for (const h of d.history) {
    const pool = NOTES[h.toStatus as keyof typeof NOTES];
    if (!pool || h.fromStatus === null) continue;
    if (h.toStatus === "declined" && h.fromStatus !== "replied" && h.fromStatus !== "agreed") continue;
    const [channel, summary, nextStep] = pool[rng.int(0, pool.length - 1)];
    out.push({ id: rng.uuid(), bloggerId: h.bloggerId, channel, summary, nextStep, at: new Date((h.at as Date).getTime() + 20 * 60_000) });
  }
  return out;
}

/** Typical price per 1000 views, UAH, by platform; audience size moves it (mid-size authors are the best value). */
const CPM_BASE: Record<Platform, number> = { telegram: 650, youtube: 900, instagram: 750, tiktok: 420 };
const CPM_SIZE: Record<string, number> = { nano: 1.1, micro: 0.75, mid: 0.95, macro: 1.2, mega: 1.45 };
/** Share of viewers who buy with the promo code, and the average order, UAH, by niche. Some niches watch but do not buy. */
const BUY_RATE: Record<string, number> = {
  beauty: 0.0026, parenting: 0.0024, books: 0.0026, education: 0.002, food: 0.0016, fitness: 0.0016, travel: 0.0008, tech: 0.001, finance: 0.0008, gaming: 0.0005,
};
const AVG_ORDER: Record<string, number> = {
  beauty: 780, parenting: 820, books: 520, education: 900, food: 600, fitness: 850, travel: 950, tech: 1100, finance: 900, gaming: 700,
};

/**
 * Fees, payments and results for everyone the brand agreed with. A separate random stream,
 * so the money side never changes the people, letters or outcomes generated above.
 */
function demoDeals(d: DemoData, seed: number): DemoData["deals"] {
  const rng = new Rng(seed + 104_729);
  const out: DemoData["deals"] = [];
  const stats = new Map(d.stats.map((s) => [s.bloggerId, s]));
  for (const b of d.bloggers) {
    if (b.status !== "agreed" && b.status !== "published") continue;
    const st = stats.get(b.id!);
    const subs = st?.subscribers ?? 10_000;
    const avg = st?.avgViews ?? Math.round(subs * 0.2);
    const size = sizeBucket(subs);
    const cpm = CPM_BASE[b.platform] * CPM_SIZE[size] * (0.85 + rng.next() * 0.35);
    const fee = Math.max(1_500, Math.round((avg / 1000) * cpm / 500) * 500);
    const published = b.status === "published";
    const at = d.history.filter((h) => h.bloggerId === b.id && h.toStatus === "published").at(-1)?.at as Date | undefined;
    out.push({
      id: rng.uuid(),
      workspaceId: b.workspaceId,
      bloggerId: b.id!,
      fee,
      payment: published ? (rng.chance(0.8) ? "paid" : "prepaid") : rng.chance(0.4) ? "prepaid" : "unpaid",
      integrationUrl: published ? `https://example.com/demo-integration/${b.handle}` : null,
      views: published ? Math.round(avg * (size === "micro" ? 1.15 : 1) * (0.7 + rng.next() * 0.8)) : null,
      publishedOn: published && at ? at.toISOString().slice(0, 10) : null,
      promoCode: promoCodeFor(DEMO_BRAND, b.handle),
      createdAt: b.updatedAt as Date,
      updatedAt: b.updatedAt as Date,
    });
  }
  // promo-code sales: their own random stream, so fees and views above stay as they were
  const sales = new Rng(seed + 130_363);
  for (const x of out) {
    if (!x.views) continue;
    const niche = d.bloggers.find((b) => b.id === x.bloggerId)!.niche ?? "";
    const orders = Math.round(x.views * (BUY_RATE[niche] ?? 0.002) * (0.4 + sales.next() * 1.3));
    x.orders = orders;
    x.revenue = Math.round((orders * (AVG_ORDER[niche] ?? 700) * (0.85 + sales.next() * 0.3)) / 10) * 10;
  }
  return out;
}

export const DEMO_ANCHOR = new Date("2026-12-12T10:00:00Z");
const WEEK_MS = 7 * 86_400_000;

export function weeksShift(now: Date, anchor = DEMO_ANCHOR): number {
  return Math.floor((now.getTime() - anchor.getTime()) / WEEK_MS) * WEEK_MS;
}

export function shiftDemo(d: DemoData, ms: number): DemoData {
  if (!ms) return d;
  const t = <T extends Date | null | undefined>(x: T): T => (x instanceof Date ? (new Date(x.getTime() + ms) as T) : x);
  const day = (s: string) => new Date(Date.parse(`${s}T12:00:00Z`) + ms).toISOString().slice(0, 10);
  return {
    templates: d.templates.map((x) => ({ ...x, createdAt: t(x.createdAt) })),
    bloggers: d.bloggers.map((x) => ({ ...x, createdAt: t(x.createdAt), updatedAt: t(x.updatedAt) })),
    stats: d.stats.map((x) => ({ ...x, fetchedAt: t(x.fetchedAt) })),
    history: d.history.map((x) => ({ ...x, at: t(x.at) })),
    messages: d.messages.map((x) => ({
      ...x, createdAt: t(x.createdAt), approvedAt: t(x.approvedAt), sentAt: t(x.sentAt), openedAt: t(x.openedAt), clickedAt: t(x.clickedAt),
    })),
    checks: d.checks.map((x) => ({ ...x, at: t(x.at) })),
    events: d.events.map((x) => ({ ...x, at: t(x.at) })),
    followups: d.followups.map((x) => ({ ...x, createdAt: t(x.createdAt), dueDate: day(x.dueDate) })),
    contacts: d.contacts.map((x) => ({ ...x, at: t(x.at) })),
    deals: d.deals.map((x) => ({ ...x, createdAt: t(x.createdAt), updatedAt: t(x.updatedAt), publishedOn: x.publishedOn ? day(x.publishedOn) : x.publishedOn })),
  };
}

/** The dataset a visitor gets: the verified anchor-date demo, moved to the current week. */
export function demoForNow(now: Date, workspaceId: string): DemoData {
  return shiftDemo(generateDemo({ now: DEMO_ANCHOR, workspaceId }), weeksShift(now));
}
