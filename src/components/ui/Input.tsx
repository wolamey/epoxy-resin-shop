"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Подпись поля */
  label?: string;
  /** Текст ошибки валидации */
  error?: string;
  /** Иконка внутри поля слева */
  icon?: ReactNode;
}

/**
 * Базовое поле ввода с подписью, иконкой и состоянием ошибки.
 * Цвета берутся из CSS-переменных активной темы.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, icon, id, ...props }, ref) => {
    const autoId = useId();
    const inputId = id ?? autoId;

    return (
      <div className="flex w-full flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-foreground"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">
              {icon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            className={cn(
              "h-11 w-full rounded-xl border bg-muted px-3.5 text-sm text-foreground",
              "placeholder:text-muted-foreground/70",
              "transition-colors outline-none",
              "focus:border-primary focus:ring-2 focus:ring-primary/30",
              "disabled:cursor-not-allowed disabled:opacity-50",
              error ? "border-red-500" : "border-border",
              icon && "pl-10",
              className,
            )}
            {...props}
          />
        </div>
        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>
    );
  },
);

Input.displayName = "Input";
