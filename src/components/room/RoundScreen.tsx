"use client";

import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { AnswerField } from "@/components/game/AnswerField";
import { LetterTile } from "@/components/game/LetterTile";
import { LanguageToggle } from "@/components/LanguageToggle";
import { cn } from "@/lib/cn";
import { formatStopwatch } from "@/lib/game/daily";
import { STOP_SECONDS } from "@/lib/room/categories";
import type { MpPlayer, MpRoom } from "@/lib/room/types";

type RoundScreenProps = {
  room: MpRoom;
  players: MpPlayer[];
  me: MpPlayer;
  answers: Record<string, string>;
  now: number;
  /** This player's answers are already in mp_submissions. */
  hasSubmitted: boolean;
  /** Host only: still in the first seconds, nobody typed into the table yet. */
  canReroll: boolean;
  onReroll: () => Promise<void>;
  onAnswerChange: (slot: string, value: string) => void;
  onStop: () => void;
  /** "I'm done (send)" during someone else's countdown. */
  onSubmit: () => void;
};

export function RoundScreen({
  room,
  players,
  me,
  answers,
  now,
  hasSubmitted,
  canReroll,
  onReroll,
  onAnswerChange,
  onStop,
  onSubmit,
}: RoundScreenProps) {
  const { t, categoryName } = useLanguage();
  const [rerolling, setRerolling] = useState(false);
  const letter = room.letter ?? "";
  const startedAt = room.roundStartedAt ? Date.parse(room.roundStartedAt) : now;
  const deadline = room.stopDeadline ? Date.parse(room.stopDeadline) : null;
  const triggerAt = deadline !== null ? deadline - STOP_SECONDS * 1000 : null;
  const stopped = deadline !== null;
  const elapsed = Math.max(0, (triggerAt ?? now) - startedAt);
  const remaining = deadline !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;

  const filled = room.categories.filter(
    (category) => (answers[String(category.slot)] ?? "").trim().length > 0,
  ).length;
  const allFilled = filled === room.categories.length;
  const stopper = room.stopTriggeredBy ?? "";
  const lastIndex = room.categories.length - 1;
  /** A STOP! by someone else never locks my fields — only the clock does. */
  const timeUp = deadline !== null && now >= deadline;
  const locked = hasSubmitted || timeUp;
  const countingDown = stopped && !hasSubmitted && !timeUp;

  const focusNext = (index: number) => {
    const target = room.categories[index + 1];
    if (!target) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    document.getElementById(`mp-answer-${target.slot}`)?.focus();
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-4 py-3 md:max-w-3xl md:px-8 lg:max-w-5xl">
          <LetterTile letter={letter} size="sm" />
          {canReroll ? (
            <button
              type="button"
              onClick={async () => {
                setRerolling(true);
                try {
                  await onReroll();
                } finally {
                  setRerolling(false);
                }
              }}
              disabled={rerolling}
              className="h-9 shrink-0 rounded-xl border border-accent/40 bg-accent-soft px-2.5 text-[11px] font-bold text-accent transition active:translate-y-0.5 disabled:opacity-60"
            >
              {t("reroll")}
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="truncate text-[11px] font-bold tracking-[0.12em] text-ink-soft uppercase">
                {t("roundLabel", { round: room.round, total: room.totalRounds, code: room.id })}
              </p>
              <span className="font-mono text-base font-black tabular-nums text-ink">
                {formatStopwatch(elapsed)}
              </span>
            </div>
            <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
              {players.map((player) => {
                const complete = player.filledCount >= room.categories.length;
                return (
                  <span
                    key={player.id}
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap",
                      player.clientId === me.clientId
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-surface text-ink-soft",
                      complete && "border-good bg-good/10 text-good",
                    )}
                  >
                    {player.nickname}: {player.filledCount}/{room.categories.length}
                  </span>
                );
              })}
            </div>
          </div>
          <LanguageToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-4 pb-32 md:max-w-3xl md:px-8 lg:max-w-5xl">
        {countingDown ? (
          <div className="mb-4 rounded-2xl bg-flame px-3.5 py-3 text-white shadow-[0_4px_0_#a8430f]">
            <p className="text-sm font-bold">{t("stopBy", { name: stopper })}</p>
            <p className="mt-0.5 text-[13px] font-semibold text-white/90">
              {t("stopRemaining", { seconds: remaining ?? 0 })}
            </p>
          </div>
        ) : hasSubmitted ? (
          <div className="mb-4 rounded-2xl border border-good/40 bg-good/10 px-3.5 py-3">
            <p className="text-sm font-bold text-good">{t("submitted")}</p>
            <p className="mt-0.5 text-[11px] text-ink-soft">
              {stopper ? t("stopBy", { name: stopper }) : t("answersLocked")}{" "}
              {remaining && remaining > 0
                ? t("waitingOthers", { seconds: remaining })
                : t("checkingShort")}
            </p>
          </div>
        ) : (
          <div className="mb-4">
            <p className="text-sm leading-relaxed text-ink-soft">
              {timeUp ? (
                t("timeUpSending")
              ) : (
                <>
                  {t("answersStartWith")} <span className="font-black text-ink">{letter}</span>.{" "}
                  {t("stopRule", { seconds: STOP_SECONDS })}
                </>
              )}
            </p>
          </div>
        )}

        <div className={cn("grid grid-cols-1 gap-3 transition md:grid-cols-2 md:gap-4", locked && "opacity-70")}>
          {room.categories.map((category, index) => (
            <AnswerField
              key={category.slot}
              id={`mp-answer-${category.slot}`}
              label={categoryName(category.name)}
              letter={letter}
              value={answers[String(category.slot)] ?? ""}
              disabled={locked}
              enterKeyHint={index === lastIndex ? "done" : "next"}
              onValueChange={(value) => onAnswerChange(String(category.slot), value)}
              onEnter={() => focusNext(index)}
            />
          ))}
        </div>
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-3xl">
          {countingDown ? (
            <button
              type="button"
              onClick={onSubmit}
              className="h-14 w-full rounded-2xl bg-flame px-4 text-base font-black tracking-wide text-white shadow-[0_6px_0_#a8430f] transition active:translate-y-0.5 active:shadow-[0_4px_0_#a8430f]"
            >
              {t("submitButton")}
            </button>
          ) : (
            <button
              type="button"
              onClick={onStop}
              disabled={locked}
              className={cn(
                "h-14 w-full rounded-2xl px-4 text-base font-black tracking-wide text-white transition",
                locked
                  ? "bg-ink/30"
                  : allFilled
                    ? "bg-flame shadow-[0_6px_0_#a8430f] active:translate-y-0.5 active:shadow-[0_4px_0_#a8430f]"
                    : "bg-accent shadow-[0_6px_0_#3f2bb3] active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3]",
              )}
            >
              {hasSubmitted ? t("sentCheck") : allFilled ? t("stopFilled") : t("stop")}
            </button>
          )}
          <p className="mt-2 text-center text-[11px] text-ink-soft">
            {countingDown
              ? t("roundFooterCountingDown", { seconds: remaining ?? 0 })
              : hasSubmitted
                ? t("roundFooterSubmitted")
                : timeUp
                  ? t("roundFooterTimeUp")
                  : allFilled
                    ? t("roundFooterFilled")
                    : t("roundFooterProgress", {
                        filled,
                        total: room.categories.length,
                      })}
          </p>
        </div>
      </footer>
    </div>
  );
}
