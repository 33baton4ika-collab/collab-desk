import type { BloggerStatus } from "@/db/schema";
import { DEMO_BRAND, DEMO_SENDER } from "@/lib/demo/content";
import { firstName } from "./render";

export type Script = { subject: string; body: string; purpose: string };

/**
 * Ready texts for the stages after the template letters: the conversation is live, so these are
 * short, plain and carry no claims about the blogger (nothing for the fact-checker to verify).
 */
export function stageScript(
  status: BloggerStatus,
  fullName: string,
  brand = process.env.BRAND_NAME || DEMO_BRAND,
  sender = process.env.SENDER_NAME || DEMO_SENDER,
): Script | null {
  const n = firstName(fullName);
  switch (status) {
    case "replied":
      return {
        purpose: "блогер відповів: надіслати бриф",
        subject: `Бриф від бренду ${brand}`,
        body: `${n}, дякую, що відповіли!\n\nНадсилаю короткий бриф: формат, терміни й бюджет. Подивіться, будь ласка, і напишіть, що вам підходить, а що варто змінити.\n\nЯкщо зручніше обговорити голосом, запропонуйте час для короткого дзвінка.\n\n${sender}, ${brand}`,
      };
    case "agreed":
      return {
        purpose: "після домовленості: договір і дати",
        subject: `Договір і дати: ${brand} × ${n}`,
        body: `${n}, радію, що домовились!\n\nНадсилаю договір і план: дата чернетки, дата публікації, промокод для аудиторії. Перевірте, будь ласка, і повідомте, якщо щось треба поправити.\n\n${sender}, ${brand}`,
      };
    case "published":
      return {
        purpose: "подяка після виходу інтеграції",
        subject: `Дякуємо за інтеграцію, ${n}!`,
        body: `${n}, дякуємо за матеріал, вийшло дуже живо!\n\nЧерез тиждень надішлю короткий звіт про результати з нашого боку. Будемо раді продовжити співпрацю.\n\n${sender}, ${brand}`,
      };
    case "no_response":
      return {
        purpose: "остання спроба після мовчання",
        subject: `Остання думка від бренду ${brand}`,
        body: `${n}, не хочу набридати, тож пишу востаннє.\n\nЯкщо співпраця зараз не на часі, просто дайте знати: повернуся, коли буде зручніше. Якщо цікаво, надішлю бриф одним повідомленням.\n\n${sender}, ${brand}`,
      };
    case "declined":
      return {
        purpose: "ввічливе завершення після відмови",
        subject: `Дякуємо за відповідь`,
        body: `${n}, дякую за чесну відповідь!\n\nЗалишу ваш контакт і, якщо можна, напишу через кілька місяців з новою ідеєю. Успіхів!\n\n${sender}, ${brand}`,
      };
    default:
      return null; // earlier stages use the template letters (AI + checks)
  }
}
