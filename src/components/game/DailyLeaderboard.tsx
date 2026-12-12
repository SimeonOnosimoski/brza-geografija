"use client";

import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/cn";
import { formatStopwatch } from "@/lib/game/daily";
import type { LeaderboardData, LeaderboardStatus } from "@/lib/game/leaderboard";

type DailyLeaderboardProps = {
  status: LeaderboardStatus;
  data: LeaderboardData | null;
};

export function DailyLeaderboard({ status, data }: DailyLeaderboardProps) {
  const { t } = useLanguage();

  if (status === "off") return null;

  const showTable = status === "ready" && data != null && data.entries.length > 0;

  return (
    <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          {t("leaderboard")}
        </h2>
        {showTable ? (
          <span className="font-mono text-[11px] font-semibold text-ink-soft tabular-nums">
            {data.totalPlayers}
          </span>
        ) : null}
      </div>

      {!showTable ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
          {status === "unavailable"
            ? t("leaderboardUnavailable")
            : status === "ready"
              ? t("leaderboardEmpty")
              : t("leaderboardLoading")}
        </p>
      ) : (
        <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border border-line">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="sticky top-0 bg-surface text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
              <tr>
                <th scope="col" className="px-2.5 py-2 font-bold">
                  {t("placeColumn")}
                </th>
                <th scope="col" className="px-2.5 py-2 font-bold">
                  {t("playerColumn")}
                </th>
                <th scope="col" className="px-2.5 py-2 text-right font-bold">
                  {t("pointsColumn")}
                </th>
                <th scope="col" className="px-2.5 py-2 text-right font-bold">
                  {t("timeLabel")}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry, index) => {
                const isPlayer = entry.playerId === data.playerId;
                return (
                  <tr
                    key={entry.id}
                    className={cn(
                      "border-t border-line",
                      isPlayer && "bg-accent-soft font-bold text-ink",
                    )}
                  >
                    <td className="px-2.5 py-2 font-mono text-[11px] text-ink-soft tabular-nums">
                      {index + 1}
                    </td>
                    <td className="max-w-0 truncate px-2.5 py-2">
                      {entry.nickname}
                      {isPlayer ? <span className="text-ink-soft"> {t("you")}</span> : null}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                      {entry.score}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono text-[11px] text-ink-soft tabular-nums">
                      {formatStopwatch(entry.elapsedSeconds * 1000)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
