import { ReopenWelcome } from "@/components/welcome-tour";
import { BarChart3, BookOpen, Check, FileText, LayoutGrid, MailCheck, MessageSquareText, Upload, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { FUNNEL_STAGES, EXIT_STATUSES } from "@/lib/funnel/statuses";
import { CHECK_INFO } from "@/lib/messages/check-info";

export const metadata = {
  title: "Як це працює · Collab Desk",
  description: "Інструкція до демо Collab Desk: яку задачу розв’язує сервіс, що означають числа й куди натискати.",
};

const STAGE_HELP: Record<(typeof FUNNEL_STAGES)[number] | (typeof EXIT_STATUSES)[number], string> = {
  new: "блогера додали в базу, ще не писали",
  message_ready: "ШІ написав лист, він чекає перевірки",
  sent: "лист пішов блогеру",
  opened: "блогер відкрив лист (орієнтовно: пошта не завжди це повідомляє)",
  replied: "блогер відповів",
  agreed: "домовились про інтеграцію",
  published: "інтеграція вийшла",
  declined: "блогер відмовився",
  no_response: "мовчить після листа і двох нагадувань",
};

const TOUR = [
  { icon: LayoutGrid, href: "/", title: "Дашборд", text: "Головне за тиждень: скільки відповіли й домовились, воронка від «Новий» до «Інтеграція вийшла», кому сьогодні пора нагадати. Дзвіночок угорі показує, що чекає на вас." },
  { icon: Users, href: "/bloggers?status=new", title: "Напишіть першому блогеру", text: "Відкрийте будь-кого зі статусом «Новий». У блоці «Написати» натисніть 💬 біля пошти: ШІ напише лист і перевірить його, текст скопіюється. Іконка пошти копіює адресу. Після відправки натисніть «✓ надіслано?», і блогер перейде в «Надіслано»." },
  { icon: MailCheck, href: "/queue", title: "Листи на перевірку", text: "Тут листи, які ШІ написав пачкою. Якщо перевірка знайшла помилку, програма сама її виправляє і показує «було → стало»: вам лишається «Схвалити виправлений лист». Вкладки вгорі перемикають категорії. Потім «Надіслати схвалені»: у демо це імітація, нікому нічого не йде." },
  { icon: Users, href: "/bloggers?status=replied", title: "Ведіть розмову", text: "Відкрийте блогера, який відповів. У «Журналі спілкування» видно, що вже обговорили; додайте свій запис і наступний крок. Кнопки «Домовились», «Інтеграція вийшла» рухають воронку, «Повернути» скасовує помилкове натискання." },
  { icon: BarChart3, href: "/analytics", title: "Хто відповідає", text: "Кому писати першим: частка відповідей за розміром аудиторії, нішею, платформою, шаблоном листа, днем і годиною. Показано лише ті закономірності, які витримують статистичну перевірку, з розміром вибірки." },
  { icon: Wallet, href: "/money", title: "Інтеграції та гроші", text: "Після «Домовились» у картці блогера є блок «Угода й результат»: гонорар, оплата, перегляди і власний промокод блогера. Замовлення й виручка за промокодом показують, скільки заробила інтеграція і чи окупилась. Сторінка «Інтеграції та гроші» зводить усе разом: бюджет, виручку, прибуток, окупність і ціну 1000 переглядів за нішею, розміром аудиторії та платформою." },
  { icon: FileText, href: "/report", title: "Звіт для керівника", text: "Одна кнопка: числа за тиждень і три висновки. Текст складено з порахованих фактів, ШІ тут нічого не вигадує." },
  { icon: Upload, href: "/import", title: "Додайте своїх блогерів", text: "«Імпортувати приклад» покаже, як програма знаходить дублі й погані рядки. Свою базу можна завантажити CSV або посиланням на Google Таблицю. На сторінці «Блогери» є «Шаблон таблиці» й «Експорт CSV»." },
] as const;

/** Static page (no sandbox needed): safe to send as the first link. */
export default function GuidePage() {
  return (
    <main className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1 text-xs font-medium text-cream-ink"><BookOpen aria-hidden size={13} /> Інструкція · 5 хвилин</span>{" "}
        <ReopenWelcome />
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Collab Desk: як це працює</h1>
        <p className="max-w-2xl text-ink-2">Сервіс для маркетолога, який домовляється з блогерами про рекламні інтеграції. Нижче: яку задачу він розв’язує, що ви побачите в демо і куди натиснути.</p>
      </header>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-[26px] bg-rose p-5 text-rose-ink">
          <h2 className="text-lg font-semibold">Ситуація</h2>
          <p className="mt-2 text-sm leading-relaxed">
            Бренд хоче рекламу в блогерів. Маркетолог знаходить 50 авторів, вручну пише кожному, веде таблицю «кому писала, хто відповів»,
            через тиждень пише нагадування, а в п’ятницю збирає звіт для керівника. На хвилю йде близько 16 годин рутини, а головне питання
            «хто відповідає і чому» лишається без відповіді.
          </p>
        </div>
        <div className="rounded-[26px] bg-mint p-5 text-mint-ink">
          <h2 className="text-lg font-semibold">Що робить Collab Desk</h2>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed">
            <li>• база блогерів без дублів, з підписниками й статусом розмови</li>
            <li>• ШІ пише персональний лист, програма перевіряє його на помилки</li>
            <li>• людина схвалює, лист іде; нагадування готуються самі</li>
            <li>• видно, хто відповідає, і готовий звіт: на хвилю менше 2 годин замість 16; при 200 блогерах на місяць це ≈ 60 годин і 15 000 ₴ економії щомісяця</li>
          </ul>
        </div>
      </section>

      <section className="rounded-[26px] bg-ink p-5 text-surface">
        <h2 className="text-lg font-semibold">Що в демо (правила гри)</h2>
        <ul className="mt-2 grid gap-2 text-sm md:grid-cols-2">
          <li className="rounded-[16px] bg-white/10 p-3">Бренд «Тиша» вигаданий. Листи підписує вигадана менеджерка Ліна.</li>
          <li className="rounded-[16px] bg-white/10 p-3">200 блогерів і три місяці історії вигадані: імена, ніки, пошти (на example.com), цифри.</li>
          <li className="rounded-[16px] bg-white/10 p-3">Листи нікому не надсилаються: «відправка» в демо тільки імітується.</li>
          <li className="rounded-[16px] bg-white/10 p-3">У кожного відвідувача своя копія. Натискайте що завгодно; кнопка ↻ у лівій панелі повертає все як було.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Пройдіть за 8 кроків</h2>
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {TOUR.map((t, i) => (
            <li key={t.title} className="card-shadow rounded-[22px] bg-surface p-4">
              <div className="flex items-center gap-3">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-semibold text-surface">{i + 1}</span>
                <h3 className="flex-1 font-semibold">{t.title}</h3>
                <t.icon aria-hidden size={18} className="text-ink-2" />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{t.text}</p>
              <Link href={t.href} className="mt-3 inline-flex rounded-full bg-sky px-3.5 py-1.5 text-xs font-medium text-sky-ink">Відкрити →</Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="card-shadow rounded-[26px] bg-surface p-5">
          <h2 className="text-lg font-semibold">Етапи розмови (статуси)</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {[...FUNNEL_STAGES, ...EXIT_STATUSES].map((s) => (
              <li key={s} className="flex items-start gap-2.5"><StatusBadge status={s} /><span className="pt-0.5 text-ink-2">{STAGE_HELP[s]}</span></li>
            ))}
          </ul>
        </div>
        <div className="space-y-3">
          <div className="card-shadow rounded-[26px] bg-surface p-5">
            <h2 className="text-lg font-semibold">Що перевіряє програма в кожному листі</h2>
            <p className="mt-1 text-xs text-ink-2">ШІ іноді помиляється. Лист із проблемою не піде, доки людина його не виправить.</p>
            <ul className="mt-3 space-y-2 text-sm">
              {Object.values(CHECK_INFO).map((c) => (
                <li key={c.label}><span className="rounded-full bg-cream px-2 py-0.5 text-xs font-medium text-cream-ink">⚑ {c.label}</span> <span className="text-ink-2">{c.explain}</span></li>
              ))}
            </ul>
          </div>
          <div className="card-shadow rounded-[26px] bg-surface p-5">
            <h2 className="text-lg font-semibold">Кнопки біля каналу</h2>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
              <li><span className="font-medium text-ink">Іконка каналу</span>: копіює пошту або відкриває профіль</li>
              <li><MessageSquareText aria-hidden size={14} className="mr-1 inline" /><span className="font-medium text-ink">Текст</span>: готовий лист під цей канал (для Instagram коротший)</li>
              <li><Check aria-hidden size={14} className="mr-1 inline" /><span className="font-medium text-ink">Надіслано</span>: позначка, що лист пішов саме цим каналом</li>
            </ul>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 rounded-[26px] bg-lilac p-5 text-lilac-ink">
        <p className="flex-1 text-sm">Код, архітектура й чесна статистика описані в README на GitHub.</p>
        <a href="https://github.com/33baton4ika-collab/collab-desk" target="_blank" rel="noopener noreferrer" className="rounded-full bg-white px-4 py-2 text-sm font-medium text-[#2e2457]">GitHub</a>
        <Link href="/" className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface">Відкрити демо</Link>
      </div>
    </main>
  );
}
