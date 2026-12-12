"use client";

import { cn } from "@/lib/cn";
import { LANGUAGES, type Language } from "@/lib/i18n";
import { useLanguage } from "@/hooks/useLanguage";

const LABELS: Record<Language, string> = { mk: "MK", en: "EN" };

/** Small MK | EN switch, shown in the header of every main screen. */
export function LanguageToggle({ className }: { className?: string }) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-line bg-surface p-0.5 text-[10px] font-bold tracking-[0.08em]",
        className,
      )}
    >
      {LANGUAGES.map((item) => {
        const active = item === language;
        return (
          <button
            key={item}
            type="button"
            onClick={() => setLanguage(item)}
            aria-pressed={active}
            className={cn(
              "rounded-full px-2 py-1 uppercase transition",
              active ? "bg-ink text-paper" : "text-ink-soft hover:text-ink",
            )}
          >
            {LABELS[item]}
          </button>
        );
      })}
    </div>
  );
}
