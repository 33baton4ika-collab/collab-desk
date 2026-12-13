import Link from "next/link";

export const metadata = {
  title: "Про проєкт · Collab Desk",
  description: "Collab Desk: імпорт блогерів, ШІ-листи з перевіркою фактів, нагадування й аналітика «хто відповідає». Демо на синтетичних даних.",
};

/**
 * Static page, no database. Served to crawlers, link previews and prefetches instead of
 * creating a demo sandbox for them (see proxy.ts).
 */
export default function AboutPage() {
  return (
    <main className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Collab Desk</h1>
      <p>
        Робочий інструмент для маркетингової команди, яка домовляється про колаборації з блогерами: імпорт контактів без дублів,
        персоналізовані листи з автоматичною перевіркою фактів, нагадування тим, хто не відповів, і аналітика того, хто
        насправді відповідає.
      </p>
      <p className="text-ink-2">
        Демо працює на синтетичних даних: 200 вигаданих блогерів і три місяці історії. Кожен відвідувач отримує власну копію,
        тож нічого не зламає іншим.
      </p>
      <Link href="/" className="inline-block rounded-full bg-ink px-4 py-2 text-sm font-medium text-surface">
        Відкрити демо
      </Link>
    </main>
  );
}
