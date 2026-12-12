"use client";

import { useSyncExternalStore } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useYesterdayWinner } from "@/hooks/useYesterdayWinner";
import { DAILY_CATEGORIES, POINTS } from "@/lib/game/constants";
import {
  formatDayLabel,
  formatStopwatch,
  getDailyLetter,
  getDayNumber,
  getSkopjeDateKey,
  shiftDateKey,
} from "@/lib/game/daily";
import {
  MAX_NICKNAME_LENGTH,
  getNicknameServerSnapshot,
  getNicknameSnapshot,
  subscribeNickname,
  updateNickname,
} from "@/lib/game/player";
import {
  getStatsServerSnapshot,
  getStatsSnapshot,
  streakForDisplay,
  subscribeStats,
} from "@/lib/game/stats";
import { isLeaderboardEnabled } from "@/lib/game/supabase";
import { LanguageToggle } from "@/components/LanguageToggle";
import { MultiplayerEntry } from "@/components/room/MultiplayerEntry";
import { LetterTile } from "./LetterTile";

type DailyIntroScreenProps = {
  onStart: () => void;
};

export function DailyIntroScreen({ onStart }: DailyIntroScreenProps) {
  const { language, t, categoryName } = useLanguage();
  const dateKey = getSkopjeDateKey();
  const dayNumber = getDayNumber(dateKey);
  const yesterdayKey = shiftDateKey(dateKey, -1);
  const leaderboardEnabled = isLeaderboardEnabled();
  // Server snapshot is empty, so the saved nickname appears after hydration.
  const nickname = useSyncExternalStore(
    subscribeNickname,
    getNicknameSnapshot,
    getNicknameServerSnapshot,
  );
  const stats = useSyncExternalStore(
    subscribeStats,
    getStatsSnapshot,
    getStatsServerSnapshot,
  );
  const streak = streakForDisplay(stats, dateKey);

  // The game starts on Day #1, so there is no "yesterday" to show before that.
  // The shared board holds Macedonian rounds only.
  const winner = useYesterdayWinner(
    leaderboardEnabled && language === "mk" && dayNumber > 1 ? yesterdayKey : null,
  );

  const rules = [t("rule1"), t("rule2"), t("rule3"), t("rule4"), t("rule5"), t("rule6")];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-8 pb-44 md:max-w-3xl md:px-8 lg:max-w-5xl lg:pb-28">
      <header>
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center rounded-full bg-ink px-3 py-1 text-[10px] font-bold tracking-[0.18em] text-paper uppercase">
            {t("dailyChallenge")}
          </span>
          <LanguageToggle />
        </div>
        <h1 className="mt-4 text-[2.6rem] leading-[0.95] font-black tracking-tight">
          {t("brandFirst")}
          <br />
          <span className="text-accent">{t("brandSecond")}</span>
        </h1>
        <p className="mt-3 text-sm font-semibold text-ink">
          {t("dayLabel", { day: dayNumber })}{" "}
          <span className="font-normal text-ink-soft">· {formatDayLabel(dateKey, language)}</span>
        </p>
      </header>

      <section className="mt-5 grid grid-cols-3 gap-2" aria-label={t("gamesPlayed")}>
        <div className="rounded-xl border border-line bg-surface px-2 py-2.5 text-center">
          <p className="font-mono text-xl font-black tabular-nums">{stats.gamesPlayed}</p>
          <p className="mt-0.5 text-[10px] font-semibold tracking-[0.08em] text-ink-soft uppercase">
            {t("gamesPlayed")}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-2 py-2.5 text-center">
          <p className="font-mono text-xl font-black tabular-nums">
            {streak}
            <span className="ml-0.5 text-[11px] font-bold text-ink-soft">
              {t("streakDays")}
            </span>
          </p>
          <p className="mt-0.5 text-[10px] font-semibold tracking-[0.08em] text-ink-soft uppercase">
            {t("streak")}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-2 py-2.5 text-center">
          <p className="font-mono text-xl font-black tabular-nums">{stats.bestScore}</p>
          <p className="mt-0.5 text-[10px] font-semibold tracking-[0.08em] text-ink-soft uppercase">
            {t("bestScore")}
          </p>
        </div>
      </section>

      {winner ? (
        <section className="mt-3 rounded-2xl border border-line bg-surface p-3.5">
          <div className="flex items-center gap-3">
            <LetterTile letter={getDailyLetter(yesterdayKey, language)} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
                {t("yesterdayChallenge")}
              </p>
              <p className="mt-0.5 truncate text-sm font-bold">{winner.nickname}</p>
              <p className="text-[11px] text-ink-soft">
                {t("scoreLine", {
                  score: winner.score,
                  time: formatStopwatch(winner.elapsedSeconds * 1000),
                })}
              </p>
            </div>
            <span aria-hidden="true" className="text-lg">
              🏆
            </span>
          </div>
        </section>
      ) : null}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-bold">{t("howToPlay")}</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink-soft">
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {DAILY_CATEGORIES.map((category) => (
            <span
              key={category.id}
              className="rounded-full border border-line bg-paper px-2.5 py-1 text-xs font-semibold text-ink"
            >
              {categoryName(category.name)}
            </span>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">{t("playWithFriends")}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">
              {t("playWithFriendsText")}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-good/10 px-2 py-0.5 text-[10px] font-bold tracking-[0.1em] text-good uppercase">
            {t("liveBadge")}
          </span>
        </div>
        <MultiplayerEntry />
      </section>

      {leaderboardEnabled ? (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <label
            htmlFor="nickname"
            className="flex items-baseline justify-between gap-2 text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase"
          >
            {t("yourNickname")}
            <span className="font-mono text-[10px] font-semibold text-ink-soft/50 tabular-nums">
              {nickname.length}/{MAX_NICKNAME_LENGTH}
            </span>
          </label>
          <input
            id="nickname"
            type="text"
            value={nickname}
            maxLength={MAX_NICKNAME_LENGTH}
            onChange={(event) => updateNickname(event.target.value)}
            autoComplete="nickname"
            spellCheck={false}
            placeholder={t("defaultPlayer")}
            className="mt-2 h-12 w-full rounded-xl border border-line bg-paper px-3.5 text-base font-medium text-ink shadow-sm outline-none transition placeholder:text-ink-soft/40 focus:border-accent focus:ring-4 focus:ring-accent/15"
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-soft">
            {t("nicknameHint", { name: t("defaultPlayer") })}
          </p>
        </section>
      ) : null}

      <section className="rounded-2xl bg-ink p-4 text-paper">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-paper/60 uppercase">
          {t("points")}
        </h2>
        <ul className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <li>
            <span aria-hidden="true">🟩</span> {t("pointsValid")} · {POINTS.valid}
          </li>
          <li>
            <span aria-hidden="true">🟫</span> {t("pointsDuplicate")} · {POINTS.duplicate}
          </li>
          <li>
            <span aria-hidden="true">⬛</span> {t("pointsMiss")} · {POINTS.miss}
          </li>
          <li>
            <span aria-hidden="true">⚡</span> {t("pointsBonus")}
          </li>
        </ul>
        <p className="mt-2 text-[10px] leading-relaxed text-paper/55">{t("pointsNote")}</p>
      </section>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-3xl">
          <button
            type="button"
            onClick={onStart}
            className="h-14 w-full rounded-2xl bg-accent px-4 text-[15px] font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3]"
          >
            {t("startButton")}
          </button>
          <p className="mt-2 text-center text-[11px] text-ink-soft">{t("startHint")}</p>
        </div>
      </footer>
    </div>
  );
}
