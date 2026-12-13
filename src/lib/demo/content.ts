/** Text material for the synthetic demo. Everything here is invented. */

/** Invented brand of the demo; the guide page says it is invented, the letters do not. */
export const DEMO_BRAND = "«Тиша»";
/** Invented sender of the demo letters (not a first name of any demo blogger, so the name check stays quiet). */
export const DEMO_SENDER = "Ліна";

export const FIRST_NAMES = [
  ["Олена", "olena"], ["Ірина", "iryna"], ["Марта", "marta"], ["Софія", "sofia"], ["Наталія", "natalia"],
  ["Юлія", "yulia"], ["Оксана", "oksana"], ["Леся", "lesia"], ["Галина", "halyna"], ["Дарина", "daryna"],
  ["Катерина", "kateryna"], ["Анна", "anna"], ["Вікторія", "viktoriia"], ["Христина", "khrystyna"], ["Зоряна", "zoriana"],
  ["Максим", "maksym"], ["Тарас", "taras"], ["Андрій", "andrii"], ["Дмитро", "dmytro"], ["Віктор", "viktor"],
  ["Ігор", "ihor"], ["Роман", "roman"], ["Богдан", "bohdan"], ["Олег", "oleh"], ["Назар", "nazar"],
  ["Остап", "ostap"], ["Сергій", "serhii"], ["Павло", "pavlo"], ["Єва", "yeva"], ["Мирослава", "myroslava"],
] as const;

export const LAST_NAMES = [
  "Вигаданенко", "Прикладна", "Тестовенко", "Умовна", "Демченко-Демо", "Зразкова", "Пробна", "Фіктивна",
  "Синтетична", "Модельна", "Макетна", "Чернеткова",
] as const;

export const MALE_FIRST_NAMES = new Set(["Максим", "Тарас", "Андрій", "Дмитро", "Віктор", "Ігор", "Роман", "Богдан", "Олег", "Назар", "Остап", "Сергій", "Павло"]);

/**
 * Adjective surnames agree in gender with the person: Прикладна → Прикладний, Зразкова → Зразковий.
 * Surnames in -енко are the same for everyone.
 */
export function surnameFor(firstName: string, lastName: string): string {
  if (!MALE_FIRST_NAMES.has(firstName)) return lastName;
  return lastName.replace(/(на|ва)$/u, (m) => `${m[0]}ий`);
}

export type Niche = { key: string; label: string; recent: string[] };

export const NICHES: Niche[] = [
  { key: "beauty", label: "б'юті", recent: ["огляд осінніх сироваток", "розбір складу кремів SPF", "догляд за шкірою взимку"] },
  { key: "food", label: "їжа", recent: ["рецепт борщу з печеним буряком", "тиждень сніданків до 10 хвилин", "закваска для хліба"] },
  { key: "tech", label: "технології", recent: ["порівняння бюджетних смартфонів", "розумний дім за вихідні", "огляд навушників"] },
  { key: "parenting", label: "батьківство", recent: ["ранкові ритуали з дітьми", "ігри без екранів", "перший рік у садочку"] },
  { key: "travel", label: "подорожі", recent: ["Карпати восени", "маршрут вихідного дня Львовом", "як пакуватися в ручну поклажу"] },
  { key: "fitness", label: "фітнес", recent: ["тренування вдома без інвентарю", "біг для початківців", "розтяжка після роботи"] },
  { key: "finance", label: "фінанси", recent: ["подушка безпеки за рік", "як вести бюджет у таблиці", "облігації простими словами"] },
  { key: "gaming", label: "ігри", recent: ["інді-ігри місяця", "огляд нової стратегії", "збірка ПК до бюджету"] },
  { key: "books", label: "книги", recent: ["книжкові новинки осені", "нон-фікшн про звички", "читацький щоденник"] },
  { key: "education", label: "освіта", recent: ["як вчити англійську щодня", "конспекти методом Корнелла", "підготовка до іспитів"] },
];

/** Audience buckets shared with analytics (stage 5). */
export const SIZE_BUCKETS = [
  { key: "nano", label: "до 10k", min: 1_500, max: 10_000 },
  { key: "micro", label: "10–50k", min: 10_000, max: 50_000 },
  { key: "mid", label: "50–200k", min: 50_000, max: 200_000 },
  { key: "macro", label: "200k–1M", min: 200_000, max: 1_000_000 },
  { key: "mega", label: "1M+", min: 1_000_000, max: 4_000_000 },
] as const;
export type SizeBucket = (typeof SIZE_BUCKETS)[number]["key"];

export function sizeBucket(subscribers: number): SizeBucket {
  for (const b of SIZE_BUCKETS) if (subscribers < b.max) return b.key;
  return "mega";
}

export const TEMPLATES = [
  {
    kind: "initial", variant: "A", name: "Перше повідомлення — A (коротке, про бренд)",
    subject: "Колаборація з {brand}",
    body:
      "Вітаю, {name}!\n\nМене звати Ліна, я відповідаю за партнерства в {brand}. {personal}\n\n" +
      "Ми шукаємо авторів у ніші «{niche}» для спільної інтеграції: один матеріал у вашому форматі, без жорсткого сценарію з нашого боку. " +
      "Чи цікаво вам обговорити формат і бюджет?\n\nГарного дня!",
  },
  {
    kind: "initial", variant: "B", name: "Перше повідомлення — B (з конкретною пропозицією)",
    subject: "{name}, ідея для спільного матеріалу",
    body:
      "Вітаю, {name}!\n\n{personal}\n\nЯ Ліна з {brand}. Маємо конкретну ідею: один матеріал у вашому форматі, " +
      "фіксований гонорар і повна свобода подачі. Ніша «{niche}» нам дуже близька.\n\n" +
      "Можу надіслати бриф одним повідомленням: зручно?",
  },
  {
    kind: "followup_1", variant: "A", name: "Нагадування 1 — A",
    subject: "Re: Колаборація з {brand}",
    body: "{name}, нагадую про свій лист щодо співпраці з {brand}. {personal} Якщо зараз не на часі, просто дайте знати.",
  },
  {
    kind: "followup_1", variant: "B", name: "Нагадування 1 — B",
    subject: "Re: {name}, ідея для спільного матеріалу",
    body: "{name}, коротко повертаюся до ідеї спільного матеріалу. {personal} Надіслати бриф?",
  },
  {
    kind: "followup_2", variant: "A", name: "Нагадування 2 — A (останнє)",
    subject: "Re: Колаборація з {brand}",
    body: "{name}, це останнє нагадування, більше не турбуватиму. Якщо колись захочете співпраці з {brand}, ми на зв'язку.",
  },
  {
    kind: "followup_2", variant: "B", name: "Нагадування 2 — B (останнє)",
    subject: "Re: {name}, ідея для спільного матеріалу",
    body: "{name}, останній раз нагадаю про ідею матеріалу. Якщо не зараз, без проблем: збережу ваш контакт на майбутнє.",
  },
] as const;

export function personalLine(nicheLabel: string, recent: string, followup: boolean): string {
  return followup
    ? `Нещодавно бачила ваш матеріал «${recent}», дуже в тему.`
    : `Мені сподобався ваш матеріал «${recent}»: видно, що аудиторія ніші «${nicheLabel}» вам довіряє.`;
}

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}
