import type { Metadata } from "next";
import { Inter, Unbounded } from "next/font/google";
import { ThemeProvider } from "@/hooks/useTheme";
import ResinBackground from "@/components/effects/ResinBackground";
import CursorGlow from "@/components/effects/CursorGlow";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
});

const unbounded = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin", "cyrillic"],
});

export const metadata: Metadata = {
  title: "Epoxy Resin Shop",
  description: "Магазин изделий из эпоксидной смолы — столы, панно, украшения.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${inter.variable} ${unbounded.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans overflow-x-hidden">
        <ThemeProvider>
          {/* Фон и свечение курсора */}
          <ResinBackground />
          <CursorGlow />
          
          {/* Контент должен быть выше фона */}
          <div className="relative z-10 min-h-screen flex flex-col">
            {children}
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}