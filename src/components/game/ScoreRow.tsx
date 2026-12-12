"use client";

import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/cn";
import { TIER_META } from "@/lib/game/scoring";
import type { ScoreTier, ScoredAnswer } from "@/lib/game/types";

const TIER_STYLES: Record<ScoredAnswer["tier"], string> = {
  valid: "bg-emerald-100 text-emerald-800",
  duplicate: "bg-orange-100 text-orange-900",
  miss: "bg-bad/10 text-bad",
  invalid: "bg-bad/10 text-bad",
};

const TIER_KEYS: Record<ScoreTier, "tierValid" | "tierDuplicate" | "tierMiss" | "tierInvalid"> = {
  valid: "tierValid",
  duplicate: "tierDuplicate",
  miss: "tierMiss",
  invalid: "tierInvalid",
};

type ScoreRowProps = {
  answer: ScoredAnswer;
  letter: string;
  /** How many of today's players wrote this exact word. */
  rarity?: { count: number; percent: number } | null;
};

export function ScoreRow({ answer, letter, rarity }: ScoreRowProps) {
  const { t, categoryName } = useLanguage();
  const isEmpty = answer.text.length === 0;
  const meta = TIER_META[answer.tier];

  const hint =
    answer.reason === "wrong-letter"
      ? t("wrongLetterWith", { letter })
      : answer.reason === "too-short"
        ? t("reasonTooShort")
        : answer.tier === "duplicate"
          ? t("reasonDuplicate")
          : answer.reason === "rejected" || answer.reason === "unverified"
            ? t(answer.reason === "rejected" ? "reasonRejected" : "reasonUnverified")
            : null;

  return (
    <li className="rounded-2xl border border-line bg-surface p-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
            {categoryName(answer.categoryName)}
          </p>
          <p
            className={cn(
              "mt-1 text-base break-words",
              isEmpty ? "text-ink-soft/50" : "font-medium text-ink",
            )}
          >
            {isEmpty ? t("noAnswer") : answer.text}
          </p>
          {hint ? <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{hint}</p> : null}
          {rarity ? (
            <p className="mt-1 text-[11px] font-semibold text-accent">
              {rarity.count <= 1
                ? t("firstToday")
                : t("rarityPercent", { percent: rarity.percent })}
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
          {t(TIER_KEYS[answer.tier])}
          <span className="font-mono">{answer.points}</span>
        </span>
      </div>
    </li>
  );
}
