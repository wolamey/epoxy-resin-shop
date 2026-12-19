"use client";

import { Sparkles } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";

/**
 * Тестовая страница Этапа 1: проверяем работу тем,
 * шрифтов и базовых UI-компонентов.
 */
export default function Home() {
  const { theme, toggleTheme } = useTheme();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-10 px-6 py-24">
      <header className="flex w-full max-w-3xl items-center justify-between">
        <span className="font-heading text-sm uppercase tracking-[0.3em] text-muted-foreground">
          Epoxy Resin Shop
        </span>
        <ThemeSwitcher />
      </header>

      <section className="flex flex-col items-center gap-6 text-center">
        <h1 className="max-w-2xl font-heading text-4xl leading-tight tracking-tight sm:text-5xl">
          Эпоксидная смола,{" "}
          <span className="text-primary">которая завораживает</span>
        </h1>
        <p className="max-w-md text-base text-muted-foreground">
          Этап 1 — архитектура и темы. Сейчас активна тема{" "}
          <strong className="text-foreground">{theme.name}</strong>:{" "}
          {theme.description.toLowerCase()}.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button onClick={toggleTheme}>
            <Sparkles className="h-4 w-4" />
            Следующая тема
          </Button>
          <Button variant="outline" onClick={toggleTheme}>
            Переключить тему
          </Button>
        </div>
      </section>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>UI Kit — предпросмотр</CardTitle>
          <CardDescription>
            Button / Card / Input в текущей палитре
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Input label="Поиск смолы" placeholder="Например, «морская волна»" />
          <div className="flex gap-3">
            <Button size="sm">Купить</Button>
            <Button size="sm" variant="muted">
              В избранное
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
