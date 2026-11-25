"use client";

import { useLeaderboard } from "@/hooks/useLeaderboard";
import { DAILY_CATEGORIES, POINTS } from "@/lib/game/constants";
import { formatDayLabel, formatStopwatch } from "@/lib/game/daily";
import { getElapsedMs } from "@/lib/game/dailyGame";
import { buildRankLine, countWordUses } from "@/lib/game/leaderboard";
import { buildShareText, scoreAnswers, sumPoints } from "@/lib/game/scoring";
import type { DailySession, SubmissionStatus } from "@/lib/game/types";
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
  const results = session.results ?? scoreAnswers(session.answers, session.letter, DAILY_CATEGORIES);
  const totalScore = session.totalScore ?? sumPoints(results);
  const elapsedMs = getElapsedMs(session);

  const { status, data } = useLeaderboard(session.dateKey, submission);
  const rankLine = buildRankLine(status, data);

  const shareText = buildShareText({
    dayNumber: session.dayNumber,
    totalScore,
    elapsedMs,
    answers: results,
    rank: data?.playerRank ?? null,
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
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-6 pb-40">
      <header className="flex items-center gap-3">
        <LetterTile letter={session.letter} />
        <div>
          <p className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
            Ден #{session.dayNumber} · {formatDayLabel(session.dateKey)}
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">Твојот резултат</h1>
          <p className="mt-0.5 text-[11px] text-ink-soft">Завршено со „Завршив“</p>
        </div>
      </header>

      <section className="mt-5 rounded-3xl bg-ink p-5 text-paper">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[0.14em] text-paper/60 uppercase">
              Вкупно поени
            </p>
            <p className="mt-1 font-mono text-4xl font-black tabular-nums">{totalScore}</p>
          </div>
          <div className="pb-1 text-right">
            <p className="text-[10px] font-bold tracking-[0.14em] text-paper/60 uppercase">Време</p>
            <p className="mt-1 font-mono text-lg font-bold tabular-nums">
              {formatStopwatch(elapsedMs)}
            </p>
          </div>
        </div>

        {rankLine ? (
          <p className="mt-3 inline-flex rounded-full bg-paper/10 px-3 py-1.5 text-[11px] font-semibold text-paper">
            {rankLine}
          </p>
        ) : null}

        <p className="mt-3 text-[11px] leading-relaxed text-paper/55">
          Обидот за денес е завршен. Нова буква и нови одговори на полноќ.
        </p>
      </section>

      <ul className="mt-4 space-y-2.5">
        {results.map((answer) => (
          <ScoreRow
            key={answer.categoryId}
            answer={answer}
            letter={session.letter}
            rarity={rarityFor(
              answer.categoryId,
              answer.normalized,
              answer.tier === "gold" || answer.tier === "silver" || answer.tier === "bronze",
            )}
          />
        ))}
      </ul>

      <DailyLeaderboard status={status} data={data} />

      <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          Како се бодува
        </h2>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] leading-relaxed text-ink-soft">
          <li>
            <span aria-hidden="true">🟨</span> Златен {POINTS.gold} — оригинален, редок збор
          </li>
          <li>
            <span aria-hidden="true">⬜</span> Сребрен {POINTS.silver} — точен, стандарден збор
          </li>
          <li>
            <span aria-hidden="true">🟫</span> Бронзен {POINTS.bronze} — повторен збор
          </li>
          <li>
            <span aria-hidden="true">⬛</span> Неточно {POINTS.miss}
          </li>
          <li>
            <span aria-hidden="true">⬛</span> Прекратко {POINTS.miss} — под 2 букви
          </li>
        </ul>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-soft/80">
          Сребрен е секој точен стандарден збор — од речникот или потврден од проверката.
          Златен е само оригинален, редок избор што проверката го потврдила; ако таа не е
          достапна, редок збор останува без поени.
        </p>
      </section>

      <TomorrowCountdown />

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md">
          <ShareButton text={shareText} />
        </div>
      </footer>
    </div>
  );
}
