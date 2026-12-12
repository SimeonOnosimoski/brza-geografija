"use client";

import { useEffect } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useStopwatch } from "@/hooks/useStopwatch";
import { cn } from "@/lib/cn";
import { DAILY_CATEGORIES } from "@/lib/game/constants";
import { formatStopwatch } from "@/lib/game/daily";
import type { DailySession } from "@/lib/game/types";
import { LanguageToggle } from "@/components/LanguageToggle";
import { AnswerField } from "./AnswerField";
import { LetterTile } from "./LetterTile";

type PlayScreenProps = {
  session: DailySession;
  onAnswerChange: (categoryId: string, value: string) => void;
  onFinish: () => void;
};

export function PlayScreen({ session, onAnswerChange, onFinish }: PlayScreenProps) {
  const { t, categoryName } = useLanguage();
  // Counts up from the saved start timestamp, so a reload keeps the clock going.
  const elapsedMs = useStopwatch(session.startedAt);
  const lastIndex = DAILY_CATEGORIES.length - 1;

  // The round starts right after tapping "Start", so this focus keeps the mobile
  // keyboard open instead of making the player tap the first field.
  useEffect(() => {
    const node = document.getElementById(`answer-${DAILY_CATEGORIES[0].id}`);
    node?.focus({ preventScroll: false });
  }, []);

  /** Next blank category, wrapping around; focus stays put when all are full. */
  const focusNextEmpty = (index: number) => {
    const isBlank = (position: number) =>
      !(session.answers[DAILY_CATEGORIES[position].id] ?? "").trim();

    const after = DAILY_CATEGORIES.slice(index + 1).map((_, offset) => index + 1 + offset);
    const before = DAILY_CATEGORIES.slice(0, index).map((_, offset) => offset);
    const target = [...after, ...before].find(isBlank) ?? after[0] ?? before[0];

    if (target === undefined) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }

    document.getElementById(`answer-${DAILY_CATEGORIES[target].id}`)?.focus();
  };

  const handleEnter = (index: number) => {
    if (index === lastIndex) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    focusNextEmpty(index);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-3 md:max-w-3xl md:px-8 lg:max-w-5xl">
          <LetterTile letter={session.letter} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-bold tracking-[0.14em] text-ink-soft uppercase">
                {t("dayLabel", { day: session.dayNumber })}
              </p>
              <p className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
                  {t("timeLabel")}
                </span>
                <span
                  role="timer"
                  aria-live="off"
                  className={cn("font-mono text-xl font-black tabular-nums text-ink")}
                >
                  {formatStopwatch(elapsedMs)}
                </span>
              </p>
            </div>
          </div>
          <LanguageToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-4 pb-32 md:max-w-3xl md:px-8 lg:max-w-5xl">
        <p className="mb-4 text-sm leading-relaxed text-ink-soft">
          {t("answersStartWith")} <span className="font-black text-ink">{session.letter}</span>.
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4">
          {DAILY_CATEGORIES.map((category, index) => (
            <AnswerField
              key={category.id}
              id={`answer-${category.id}`}
              label={categoryName(category.name)}
              letter={session.letter}
              value={session.answers[category.id] ?? ""}
              autoFocus={index === 0}
              enterKeyHint={index === lastIndex ? "done" : "next"}
              onValueChange={(value) => onAnswerChange(category.id, value)}
              onEnter={() => handleEnter(index)}
            />
          ))}
        </div>
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-3xl">
          <button
            type="button"
            onClick={onFinish}
            className="h-14 w-full rounded-2xl bg-accent px-4 text-base font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3]"
          >
            {t("finish")}
          </button>
          <p className="mt-2 text-center text-[11px] text-ink-soft">{t("finishHint")}</p>
        </div>
      </footer>
    </div>
  );
}
