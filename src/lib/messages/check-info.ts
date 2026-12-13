import type { ReviewReason } from "@/db/schema";

type Check = ReviewReason["check"];

/** Plain-language names and explanations of the automatic checks. Shown wherever a letter is flagged. */
export const CHECK_INFO: Record<Check, { label: string; explain: string }> = {
  name_match: {
    label: "ім’я не збігається",
    explain: "У листі звертання або нік не того блогера, що в картці. Так буває, коли ШІ плутає людей.",
  },
  niche_match: {
    label: "не та тема",
    explain: "Лист говорить про іншу нішу, ніж у блогера (наприклад, про ігри замість кулінарії).",
  },
  placeholders: {
    label: "незаповнене поле",
    explain: "У тексті лишився шаблонний шматок на кшталт {name}: значення не підставилося.",
  },
  length: {
    label: "довжина",
    explain: "Лист задовгий або закороткий за правилами в налаштуваннях.",
  },
  stoplist: {
    label: "заборонені слова",
    explain: "Є слова зі стоп-листа (наприклад, «гарантуємо», «100% охоплення»): обіцянки, яких бренд не дає.",
  },
  ai_factcheck: {
    label: "вигаданий факт",
    explain: "Другий прохід ШІ знайшов у листі факт про блогера, якого немає в даних (цифру, назву, подію).",
  },
};
