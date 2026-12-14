"use client";

import { BarChart3, BookOpen, LayoutGrid, MailCheck, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const KEY = "cd-welcome-seen";
const EVENT = "cd-welcome";

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function seen() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true; // storage blocked: never nag on every page
  }
}

type Slide = { kicker: string; title: string; icon?: typeof LayoutGrid; body: ReactNode };

const SLIDES: Slide[] = [
  {
    kicker: "Лист від авторки",
    title: "Добрий день!",
    body: (
      <div className="space-y-3">
        <p>
          Мене звати Анна. За останній час я створила чимало проєктів і оптимізувала багато процесів, і робочих, і особистих.
        </p>
        <p>
          На жаль, показати їх не можу: частина під NDA, а частина надто особиста. Ділитися своїм трекером звичок і бюджетом на каву
          я поки морально не готова :D
        </p>
        <p>
          Тому за мотивами своєї роботи я зібрала цей дашборд. Функції взяла з тих, якими користуюся сама, тож і тематика близька до
          моїх реальних задач: аутріч до блогерів, листи, етапи розмови, звіти.
        </p>
        <p>Дякую, що зазирнули!<br />Анна</p>
      </div>
    ),
  },
  {
    kicker: "Суть проєкту",
    title: "Що таке Collab Desk",
    body: (
      <div className="space-y-3">
        <p>
          Сервіс для маркетолога, який домовляється з блогерами про рекламу бренду. Зазвичай це ручна рутина: знайти авторів, кожному
          написати, вести таблицю «кому писала, хто відповів», нагадувати, а в п’ятницю збирати звіт. На 50 блогерів іде близько
          16 годин, а питання «хто відповідає і чому» так і лишається без відповіді.
        </p>
        <p className="font-medium">Collab Desk бере рутину на себе:</p>
        <ul className="space-y-2">
          <li className="rounded-[16px] bg-surface-2 p-3">тримає базу блогерів без дублів, з аудиторією та етапом розмови;</li>
          <li className="rounded-[16px] bg-surface-2 p-3">ШІ пише кожному персональний лист, програма перевіряє його і сама виправляє помилки;</li>
          <li className="rounded-[16px] bg-surface-2 p-3">показує, хто відповідає краще, і готує звіт. Замість 16 годин на хвилю — менше 2.</li>
          <li className="rounded-[16px] bg-ink p-3 text-surface">У грошах: при 200 блогерах на місяць це ≈ 60 годин і 15 000 ₴ економії щомісяця, 180 000 ₴ на рік.</li>
        </ul>
      </div>
    ),
  },
  {
    kicker: "Що на вас чекає",
    title: "Коротка інструкція",
    body: (
      <div className="space-y-3">
        <p>Далі 4 кроки, приблизно хвилина читання. Після них буде зрозуміло, що тут відбувається і куди натискати.</p>
        <ul className="space-y-2">
          <li className="rounded-[16px] bg-surface-2 p-3">Бренд «Тиша», менеджерка Ліна і 200 блогерів вигадані.</li>
          <li className="rounded-[16px] bg-surface-2 p-3">Листи нікому не надсилаються: відправка в демо тільки імітується.</li>
          <li className="rounded-[16px] bg-surface-2 p-3">У вас своя копія. Натискайте що завгодно, нічого не зламаєте.</li>
        </ul>
      </div>
    ),
  },
  {
    kicker: "Крок 1 з 4",
    title: "Дашборд",
    icon: LayoutGrid,
    body: (
      <p>
        Головне за тиждень: скільки блогерів відповіли й домовились, воронка від «Новий» до «Інтеграція вийшла» і кому сьогодні пора
        нагадати. Дзвіночок угорі показує, що чекає на вас.
      </p>
    ),
  },
  {
    kicker: "Крок 2 з 4",
    title: "Блогери",
    icon: Users,
    body: (
      <p>
        Відкрийте будь-кого зі списку. «Етап розмови» показує, де ви зараз і що далі. У блоці «Написати»: іконка каналу копіює пошту чи
        відкриває профіль, 💬 копіює готовий текст, ✓ позначає, що ви написали. Унизу журнал спілкування, як у CRM.
      </p>
    ),
  },
  {
    kicker: "Крок 3 з 4",
    title: "Листи на перевірку",
    icon: MailCheck,
    body: (
      <p>
        ШІ пише листи, а програма перевіряє кожен: те ім’я, та тема, без заборонених слів і вигаданих фактів. Якщо знайшла помилку,
        сама виправляє і показує «було → стало». Від вас тільки «Схвалити».
      </p>
    ),
  },
  {
    kicker: "Крок 4 з 4",
    title: "Аналітика і гроші",
    icon: BarChart3,
    body: (
      <p>
        «Хто відповідає» підказує, кому писати першим. «Інтеграції та гроші» показує бюджет, оплати й скільки заробила кожна
        інтеграція за промокодом блогера: що окупилось, а що ні, у яких нішах і розмірах аудиторії. «Звіт» збирає тиждень у кілька цифр для керівника.
      </p>
    ),
  },
  {
    kicker: "І наостанок",
    title: "Не переживайте, якщо щось забудете",
    body: (
      <div className="space-y-4">
        <p>До інструкції завжди можна повернутися. Вона під цією кнопкою вгорі дашборду:</p>
        <span className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-surface">
          <BookOpen aria-hidden size={16} /> Інструкція
        </span>
        <p className="text-ink-2">
          А ще в меню: іконка книжки <BookOpen aria-hidden size={14} className="inline align-[-2px]" /> «Як це працює».
        </p>
      </div>
    ),
  },
];

/** First-visit introduction: a short cover letter, then how to use the dashboard. Shown once per browser. */
export function WelcomeTour() {
  const path = usePathname();
  const done = useSyncExternalStore(subscribe, seen, () => true);
  const [i, setI] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const open = !done && path !== "/guide" && path !== "/about";

  const close = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    window.dispatchEvent(new Event(EVENT));
    setI(0);
  };

  useEffect(() => {
    if (!open) return;
    nextRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") setI((x) => Math.min(x + 1, SLIDES.length - 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(x - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, i]);

  if (!open) return null;
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;
  const Icon = s.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="card-shadow relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-[28px] bg-surface p-5 sm:p-8">
        <button type="button" onClick={close} aria-label="Закрити вступ" className="absolute right-4 top-4 rounded-full p-2 text-ink-2 hover:bg-surface-2">
          <X aria-hidden size={18} />
        </button>
        <p className="text-xs font-medium uppercase tracking-wide text-ink-2">{s.kicker}</p>
        <h2 id="welcome-title" className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
          {Icon && (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-sky text-sky-ink">
              <Icon aria-hidden size={18} />
            </span>
          )}
          {s.title}
        </h2>
        <div className="mt-4 text-[15px] leading-relaxed sm:min-h-48">{s.body}</div>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="flex justify-center gap-1.5 sm:justify-start" aria-label={`Слайд ${i + 1} з ${SLIDES.length}`}>
            {SLIDES.map((_, k) => (
              <button
                key={k}
                type="button"
                onClick={() => setI(k)}
                aria-label={`Слайд ${k + 1}`}
                className={`h-2 rounded-full transition-all ${k === i ? "w-6 bg-ink" : "w-2 bg-line"}`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            {i > 0 ? (
              <button type="button" onClick={() => setI(i - 1)} className="rounded-full border border-line px-4 py-2 text-sm">
                Назад
              </button>
            ) : (
              <button type="button" onClick={close} className="px-2 py-2 text-sm text-ink-2 hover:underline">
                Пропустити
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={() => (last ? close() : setI(i + 1))}
              className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-surface"
            >
              {last ? "Почати" : "Далі →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Show the intro again": clears the flag and opens the dashboard, where the tour appears. */
export function ReopenWelcome() {
  return (
    <Link
      href="/"
      onClick={() => {
        try {
          localStorage.removeItem(KEY);
        } catch {}
        window.dispatchEvent(new Event(EVENT));
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-medium"
    >
      Показати вступ ще раз
    </Link>
  );
}
