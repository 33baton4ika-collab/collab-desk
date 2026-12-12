import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Nav } from "@/components/nav";
import "./globals.css";

const sans = Inter({ variable: "--font-sans-ui", subsets: ["latin", "cyrillic"] });
const mono = JetBrains_Mono({ variable: "--font-mono-ui", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "Collab Desk",
  description: "Аутріч до блогерів без ручної рутини",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk" className={`${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <div role="note" className="border-b border-line bg-surface px-4 py-2 text-center text-xs text-ink-2">
          Демо-пісочниця: усі блогери й історія <strong className="font-medium text-ink">синтетичні</strong>, листи реальним людям не
          надсилаються. Ваші зміни бачите тільки ви.{" "}
          {/* plain <a>: must not be prefetched, it creates a new sandbox */}
          <a href="/sandbox/new?next=/" rel="nofollow" className="underline">
            Скинути демо
          </a>
        </div>
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 md:flex-row md:px-6">
          <aside className="md:w-48 md:shrink-0">
            <div className="mb-4 px-3 text-lg font-semibold tracking-tight">Collab Desk</div>
            <Nav />
          </aside>
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </body>
    </html>
  );
}
