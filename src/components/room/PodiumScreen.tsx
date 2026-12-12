"use client";

import { useMemo } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { ShareButton } from "@/components/game/ShareButton";
import { LanguageToggle } from "@/components/LanguageToggle";
import { cn } from "@/lib/cn";
import type { MpPlayer, MpRoom } from "@/lib/room/types";

const MEDALS = ["🥇", "🥈", "🥉"];

type PodiumScreenProps = {
  room: MpRoom;
  players: MpPlayer[];
  me: MpPlayer;
  isHost: boolean;
  onRestart: () => void | Promise<void>;
};

export function PodiumScreen({ room, players, me, isHost, onRestart }: PodiumScreenProps) {
  const { t } = useLanguage();
  const ranked = useMemo(
    () => [...players].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname)),
    [players],
  );

  const myPlace = ranked.findIndex((player) => player.clientId === me.clientId) + 1;
  const podium = ranked.slice(0, 3);

  const shareText = [
    t("shareRoomTitle"),
    t("shareRoomLine", { code: room.id, rounds: room.totalRounds }),
    ...podium.map((player, index) => `${MEDALS[index]} ${player.nickname} — ${player.score}`),
  ].join("\n");

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-6 pb-40 md:max-w-3xl md:px-8 lg:max-w-5xl">
      <header>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-bold tracking-[0.18em] text-ink-soft uppercase">
            {t("roomEnd", { code: room.id })}
          </p>
          <LanguageToggle />
        </div>
        <h1 className="mt-1 text-3xl font-black tracking-tight">{t("finalResults")}</h1>
        {myPlace > 0 ? (
          <p className="mt-1 text-sm font-semibold text-ink-soft">
            <span className="font-mono text-ink">
              {t("yourPlaceLine", { place: myPlace, total: ranked.length })}
            </span>
          </p>
        ) : null}
      </header>

      <section className="mt-4 space-y-2">
        {podium.map((player, index) => (
          <div
            key={player.id}
            className={cn(
              "flex items-center gap-3 rounded-2xl border p-3.5",
              index === 0 ? "border-accent/40 bg-accent-soft" : "border-line bg-surface",
            )}
          >
            <span aria-hidden="true" className="text-2xl">
              {MEDALS[index]}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">
                {player.nickname}
                {player.clientId === me.clientId ? (
                  <span className="ml-1.5 text-[10px] font-bold text-ink-soft">{t("you")}</span>
                ) : null}
              </p>
              <p className="text-[10px] tracking-[0.1em] text-ink-soft uppercase">
                {index === 0 ? t("winner") : t("placeN", { place: index + 1 })}
              </p>
            </div>
            <span className="font-mono text-xl font-black tabular-nums">{player.score}</span>
          </div>
        ))}
      </section>

      {ranked.length > 3 ? (
        <section className="mt-3 rounded-2xl border border-line bg-surface p-3.5">
          <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
            {t("others")}
          </h2>
          <ul className="mt-2 space-y-1">
            {ranked.slice(3).map((player, index) => (
              <li key={player.id} className="flex items-baseline gap-2 text-sm">
                <span className="w-6 font-mono text-[11px] font-bold text-ink-soft tabular-nums">
                  {index + 4}.
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{player.nickname}</span>
                <span className="font-mono text-sm font-bold tabular-nums">{player.score}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">{t("podiumShareNote")}</p>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md space-y-2 md:max-w-2xl lg:max-w-3xl">
          <ShareButton text={shareText} />
          {isHost ? (
            <button
              type="button"
              onClick={() => void onRestart()}
              className="h-12 w-full rounded-xl border border-ink/15 bg-paper text-sm font-bold text-ink transition active:translate-y-0.5"
            >
              {t("playAgain")}
            </button>
          ) : (
            <p className="text-center text-[11px] text-ink-soft">{t("hostCanReset")}</p>
          )}
        </div>
      </footer>
    </div>
  );
}
