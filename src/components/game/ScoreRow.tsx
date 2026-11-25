"use client";

import { cn } from "@/lib/cn";
import { REASON_LABELS, TIER_META } from "@/lib/game/scoring";
import type { ScoredAnswer } from "@/lib/game/types";

const TIER_STYLES: Record<ScoredAnswer["tier"], string> = {
  gold: "bg-amber-100 text-amber-900",
  silver: "bg-slate-100 text-slate-600",
  bronze: "bg-orange-100 text-orange-900",
  miss: "bg-bad/10 text-bad",
  invalid: "bg-bad/10 text-bad",
};

type ScoreRowProps = {
  answer: ScoredAnswer;
  letter: string;
  /** How many of today's players wrote this exact word. */
  rarity?: { count: number; percent: number } | null;
};

export function ScoreRow({ answer, letter, rarity }: ScoreRowProps) {
  const isEmpty = answer.text.length === 0;
  const meta = TIER_META[answer.tier];

  const hint =
    answer.reason === "wrong-letter"
      ? `Не започнува со буквата ${letter}`
      : answer.reason === "too-short"
        ? REASON_LABELS["too-short"]
        : answer.reason === "duplicate"
          ? REASON_LABELS.duplicate
          : answer.reason === "verified"
            ? null
            : answer.reason === "rejected" || answer.reason === "unverified"
              ? REASON_LABELS[answer.reason]
              : null;

  return (
    <li className="rounded-2xl border border-line bg-surface p-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
            {answer.categoryName}
          </p>
          <p
            className={cn(
              "mt-1 text-base break-words",
              isEmpty ? "text-ink-soft/50" : "font-medium text-ink",
            )}
          >
            {isEmpty ? "Нема одговор" : answer.text}
          </p>
          {hint ? <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{hint}</p> : null}
          {rarity ? (
            <p className="mt-1 text-[11px] font-semibold text-accent">
              {rarity.count <= 1
                ? "Прв што го напишал денес!"
                : `Го напишале ${rarity.percent}% од играчите`}
            </p>
          ) : null}
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
            TIER_STYLES[answer.tier],
          )}
        >
          <span aria-hidden="true">{meta.emoji}</span>
          {meta.label}
          <span className="font-mono">{answer.points}</span>
        </span>
      </div>
    </li>
  );
}
