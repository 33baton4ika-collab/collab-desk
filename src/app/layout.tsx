import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { Sidebar } from "@/components/sidebar";
import { THEME_SCRIPT } from "@/components/theme-toggle";
import { WelcomeTour } from "@/components/welcome-tour";
import { Suspense } from "react";
import "./globals.css";

const sans = Inter({ variable: "--font-sans-ui", subsets: ["latin", "cyrillic"] });
const mono = JetBrains_Mono({ variable: "--font-mono-ui", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "Collab Desk",
  description: "Аутріч до блогерів без ручної рутини",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk" suppressHydrationWarning className={`${sans.variable} ${mono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full p-2 sm:p-4 md:p-6">
        <div className="app-shell mx-auto flex min-h-[calc(100vh-1rem)] max-w-[1440px] flex-col gap-2 rounded-[32px] p-2 sm:min-h-[calc(100vh-2rem)] md:min-h-[calc(100vh-3rem)] md:flex-row">
          <p role="note" className="sr-only">
            Демо: бренд і блогери вигадані, листи нікому не надсилаються. Ваші зміни бачите тільки ви.
          </p>
          <Sidebar />
          <div className="glass min-w-0 flex-1 rounded-[26px] p-3 sm:p-4 md:p-6">{children}</div>
        </div>
        <Suspense fallback={null}>
          <WelcomeTour />
        </Suspense>
      </body>
    </html>
  );
}
