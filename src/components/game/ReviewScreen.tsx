"use client";

import { useLanguage } from "@/hooks/useLanguage";
import { useLeaderboard } from "@/hooks/useLeaderboard";
import { DAILY_CATEGORIES, POINTS } from "@/lib/game/constants";
import { formatDayLabel, formatStopwatch } from "@/lib/game/daily";
import { getElapsedMs } from "@/lib/game/dailyGame";
import { buildRankLine, countWordUses } from "@/lib/game/leaderboard";
import { buildShareText, scoreAnswers, totalWithBonus } from "@/lib/game/scoring";
import type { DailySession, SubmissionStatus } from "@/lib/game/types";
import { LanguageToggle } from "@/components/LanguageToggle";
import { MultiplayerEntry } from "@/components/room/MultiplayerEntry";
import { DailyLeaderboard } from "./DailyLeaderboard";
import { LetterTile } from "./LetterTile";
import { ScoreRow } from "./ScoreRow";
import { ShareButton } from "./ShareButton";
import { TomorrowCountdown } from "./TomorrowCountdown";

type ReviewScreenProps = {
  session: DailySession;
  submission: SubmissionStatus;
};

/** Percentages are only meaningful once a few players have submitted. */
const MIN_PLAYERS_FOR_RARITY = 5;

export function ReviewScreen({ session, submission }: ReviewScreenProps) {
  const { language, t } = useLanguage();
  const results = session.results ?? scoreAnswers(session.answers, session.letter, DAILY_CATEGORIES);
  const speedBonus = session.speedBonus ?? 0;
  const totalScore = session.totalScore ?? totalWithBonus(results, speedBonus);
  const elapsedMs = getElapsedMs(session);

  // English rounds have no leaderboard yet, so the mixed table stays hidden.
  const { status, data } = useLeaderboard(
    session.language === "en" ? null : session.dateKey,
    submission,
  );
  const rankLine = buildRankLine(status, data, language);

  const shareText = buildShareText({
    dayNumber: session.dayNumber,
    totalScore,
    elapsedMs,
    answers: results,
    rank: data?.playerRank ?? null,
    speedBonus,
    language,
  });

  const rarityFor = (categoryId: string, normalized: string, scored: boolean) => {
    if (!data || !scored || !normalized || data.entries.length === 0) return null;
    // Below five players the percentage says more about the sample than about
    // the word, so it stays hidden until the day has some company.
    if (data.totalPlayers < MIN_PLAYERS_FOR_RARITY) return null;
    const count = countWordUses(data.entries, categoryId, normalized);
    if (count === 0) return null;
    return { count, percent: Math.max(1, Math.round((count / data.entries.length) * 100)) };
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-6 pb-40 md:max-w-3xl md:px-8 lg:max-w-5xl">
      <header className="flex items-center gap-3">
        <LetterTile letter={session.letter} />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
            {t("dayLabel", { day: session.dayNumber })} · {formatDayLabel(session.dateKey, language)}
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">{t("yourResult")}</h1>
          <p className="mt-0.5 text-[11px] text-ink-soft">{t("finishedWith")}</p>
        </div>
        <LanguageToggle />
      </header>

      <section className="mt-5 rounded-3xl bg-ink p-5 text-paper">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.14em] text-paper/60 uppercase">
              {t("totalPoints")}
            </p>
            <p className="mt-1 font-mono text-4xl font-black tabular-nums">{totalScore}</p>
          </div>
          <div className="pb-1 text-right">
            <p className="text-[10px] font-bold tracking-[0.14em] text-paper/60 uppercase">
              {t("timeLabel")}
            </p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {formatStopwatch(elapsedMs)}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {speedBonus > 0 ? (
            <p className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11px] font-bold text-white">
              <span aria-hidden="true">⚡</span>
              {t("speedBonus", { points: speedBonus })}
            </p>
          ) : null}
          {rankLine ? (
            <p className="inline-flex rounded-full bg-paper/10 px-3 py-1.5 text-[11px] font-semibold text-paper">
              {rankLine}
            </p>
          ) : null}
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-paper/55">{t("attemptOver")}</p>
      </section>

      <ul className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3 md:items-start">
        {results.map((answer) => (
          <ScoreRow
            key={answer.categoryId}
            answer={answer}
            letter={session.letter}
            rarity={rarityFor(
              answer.categoryId,
              answer.normalized,
              answer.tier === "valid" || answer.tier === "duplicate",
            )}
          />
        ))}
      </ul>

      <DailyLeaderboard status={status} data={data} />

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          {t("howScored")}
        </h2>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] leading-relaxed text-ink-soft">
          <li>
            <span aria-hidden="true">🟩</span> {t("tierValid")}{" "}
            {t("scoreCorrect", { points: POINTS.valid })}
          </li>
          <li>
            <span aria-hidden="true">🟫</span> {t("tierDuplicate")}{" "}
            {t("scoreDuplicate", { points: POINTS.duplicate })}
          </li>
          <li>
            <span aria-hidden="true">⬛</span> {t("tierMiss")}{" "}
            {t("scoreMiss", { points: POINTS.miss })}
          </li>
          <li>
            <span aria-hidden="true">⚡</span> {t("scoreBonus")}
          </li>
        </ul>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-soft/80">{t("scoringNote")}</p>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">{t("playWithFriends")}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
              {t("reviewPlayText")}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-good/10 px-2 py-0.5 text-[10px] font-bold tracking-[0.1em] text-good uppercase">
            {t("liveBadge")}
          </span>
        </div>
        <MultiplayerEntry />
      </section>

      <TomorrowCountdown />

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-3xl">
          <ShareButton text={shareText} />
        </div>
      </footer>
    </div>
  );
}
