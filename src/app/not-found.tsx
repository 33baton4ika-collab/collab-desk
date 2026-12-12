import Link from "next/link";

export default function NotFound() {
  return (
    <main className="max-w-xl space-y-3 py-10">
      <h1 className="text-xl font-semibold">Сторінку не знайдено</h1>
      <p className="text-sm text-ink-2">Можливо, посилання застаріло або веде в іншу демо-пісочницю.</p>
      <Link href="/" className="text-sm underline">На дашборд</Link>
    </main>
  );
}
