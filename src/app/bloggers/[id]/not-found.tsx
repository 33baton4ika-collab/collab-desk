import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-2 py-10 text-center">
      <p className="text-lg font-medium">Блогера не знайдено</p>
      <p className="text-sm text-ink-2">Можливо, його видалили або посилання з іншої демо-пісочниці.</p>
      <Link href="/bloggers" className="text-sm underline">До списку блогерів</Link>
    </div>
  );
}
