import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Sidebar } from "@/components/sidebar";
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
      <body className="min-h-full p-2 sm:p-4 md:p-6">
        <div className="app-shell mx-auto flex min-h-[calc(100vh-1rem)] max-w-[1440px] flex-col gap-3 rounded-[32px] p-2 sm:min-h-[calc(100vh-2rem)] sm:p-3 md:min-h-[calc(100vh-3rem)] md:flex-row md:gap-4 md:p-4">
          <p role="note" className="sr-only">
            Демо-пісочниця: усі блогери й історія синтетичні, листи реальним людям не надсилаються. Ваші зміни бачите тільки ви.
          </p>
          <Sidebar />
          <div className="min-w-0 flex-1 px-1 pb-2 md:px-2 md:py-2">{children}</div>
        </div>
      </body>
    </html>
  );
}
