"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { LanguageToggle } from "@/components/LanguageToggle";
import { copyToClipboard } from "@/lib/clipboard";
import { cn } from "@/lib/cn";
import {
  CATEGORY_PRESETS,
  MAX_CATEGORY_LENGTH,
  ROUND_OPTIONS,
  buildCategory,
  cleanCategoryName,
} from "@/lib/room/categories";
import type { MpPlayer, MpRoom, RoomCategory } from "@/lib/room/types";

type LobbyScreenProps = {
  room: MpRoom;
  players: MpPlayer[];
  me: MpPlayer;
  isHost: boolean;
  onSaveCategories: (categories: RoomCategory[]) => void | Promise<void>;
  onSaveRounds: (rounds: number) => void | Promise<void>;
  onStart: () => void | Promise<void>;
};

export function LobbyScreen({
  room,
  players,
  me,
  isHost,
  onSaveCategories,
  onSaveRounds,
  onStart,
}: LobbyScreenProps) {
  const { t, categoryName } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);

  const handleCopy = async () => {
    // Always the live origin and the canonical uppercase code — never whatever
    // case the current tab happens to show.
    const url = `${window.location.origin}/room/${room.id.toUpperCase()}`;
    const ok = await copyToClipboard(url);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleStart = async () => {
    setStarting(true);
    await onStart();
    setStarting(false);
  };

  const fixed = room.categories.filter((category) => category.slot <= 4);
  const chosen = room.categories.filter((category) => category.slot > 4);
  const canStart = players.length >= 2;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-6 pb-40 md:max-w-3xl md:px-8 lg:max-w-5xl lg:pb-12">
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div className="flex flex-col">
      <header>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-bold tracking-[0.18em] text-ink-soft uppercase">
            {t("liveRoom")}
          </p>
          <LanguageToggle />
        </div>
        <div className="mt-1 flex items-end justify-between gap-3">
          <p className="font-mono text-[2.4rem] leading-none font-black tracking-[0.16em]">
            {room.id}
          </p>
          <button
            type="button"
            onClick={handleCopy}
            className="h-10 shrink-0 rounded-xl border border-line bg-surface px-3 text-[12px] font-bold text-ink transition active:translate-y-0.5"
          >
            {copied ? t("copied") : t("copyLink")}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-soft">{t("linkHint", { code: room.id })}</p>
      </header>

      <section className="mt-4 rounded-2xl border border-line bg-surface p-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
            {t("players")}
          </h2>
          <span className="font-mono text-[11px] font-bold tabular-nums">{players.length}</span>
        </div>
        <ul className="mt-2 space-y-1.5">
          {players.map((player) => (
            <li
              key={player.id}
              className="flex items-center gap-2 rounded-xl border border-line bg-paper px-2.5 py-2"
            >
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {player.nickname}
                {player.clientId === me.clientId ? (
                  <span className="ml-1.5 text-[10px] font-bold text-ink-soft">{t("you")}</span>
                ) : null}
              </span>
              {player.clientId === room.hostClientId ? (
                <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
                  {t("hostBadge")}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {!canStart ? (
          <p className="mt-2 text-[11px] text-ink-soft">{t("needTwoPlayers")}</p>
        ) : null}
      </section>

      {/* On desktop the start action belongs to the left column, under the players. */}
      <div className="mt-4 hidden lg:block">
        <StartAction
          isHost={isHost}
          canStart={canStart}
          starting={starting}
          onStart={handleStart}
        />
      </div>
      </div>

      <div className="flex flex-col">
      <section className="mt-3 rounded-2xl border border-line bg-surface p-3.5 lg:mt-0">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          {t("categories")}
        </h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {fixed.map((category) => (
            <span
              key={category.slot}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-paper px-2.5 py-1 text-[11px] font-semibold text-ink"
            >
              <span aria-hidden="true" className="text-[10px] text-ink-soft/60">
                🔒
              </span>
              {categoryName(category.name)}
            </span>
          ))}
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-soft">
          {t("lockedCategoriesHint")}
        </p>

        <div className="mt-3 space-y-2.5">
          {chosen.map((category) => (
            <ChosenCategoryEditor
              key={category.slot}
              slot={category.slot}
              initialName={category.name}
              editable={isHost}
              onCommit={(name) =>
                onSaveCategories(
                  room.categories.map((item) =>
                    item.slot === category.slot ? buildCategory(item.slot, name) : item,
                  ),
                )
              }
            />
          ))}
        </div>
      </section>

      <section className="mt-3 rounded-2xl border border-line bg-surface p-3.5">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          {t("rounds")}
        </h2>
        <div className="mt-2 flex gap-2">
          {ROUND_OPTIONS.map((rounds) => {
            const active = room.totalRounds === rounds;
            return (
              <button
                key={rounds}
                type="button"
                disabled={!isHost}
                onClick={() => onSaveRounds(rounds)}
                className={cn(
                  "h-11 flex-1 rounded-xl text-sm font-bold transition",
                  active
                    ? "bg-ink text-paper"
                    : "border border-line bg-paper text-ink disabled:text-ink-soft/60",
                )}
              >
                {rounds}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] text-ink-soft">{t("roundsHint")}</p>
      </section>
      </div>
      </div>

      {/* Narrow screens keep the pinned action bar; it is hidden from lg up. */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
        <div className="mx-auto w-full max-w-md md:max-w-2xl">
          <StartAction
            isHost={isHost}
            canStart={canStart}
            starting={starting}
            onStart={handleStart}
          />
        </div>
      </footer>
    </div>
  );
}

type StartActionProps = {
  isHost: boolean;
  canStart: boolean;
  starting: boolean;
  onStart: () => void | Promise<void>;
};

function StartAction({ isHost, canStart, starting, onStart }: StartActionProps) {
  const { t } = useLanguage();

  if (!isHost) {
    return (
      <p className="pb-1 text-center text-[12px] font-semibold text-ink-soft">
        {t("waitingHostStart")}
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void onStart()}
        disabled={!canStart || starting}
        className="h-14 w-full rounded-2xl bg-accent px-4 text-[15px] font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3] disabled:bg-ink/25 disabled:shadow-none"
      >
        {starting ? t("starting") : t("startGame")}
      </button>
      <p className="mt-2 text-center text-[11px] text-ink-soft">
        {canStart ? t("startHintReady") : t("startHintWaiting")}
      </p>
    </>
  );
}

type ChosenCategoryEditorProps = {
  slot: number;
  initialName: string;
  editable: boolean;
  onCommit: (name: string) => void | Promise<void>;
};

function ChosenCategoryEditor({
  slot,
  initialName,
  editable,
  onCommit,
}: ChosenCategoryEditorProps) {
  const { t, categoryName } = useLanguage();
  const [value, setValue] = useState(initialName);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const push = (next: string) => {
    setValue(next);
    if (!editable) return;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void onCommit(next), 450);
  };

  const activePreset = CATEGORY_PRESETS.find(
    (preset) => preset.name.toLowerCase() === cleanCategoryName(value).toLowerCase(),
  );

  return (
    <div className="rounded-xl border border-line bg-paper p-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
          {t("slotLabel", { slot })}
        </span>
        {activePreset ? (
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
            {activePreset.classicId ? t("badgeDictionary") : t("badgeFree")}
          </span>
        ) : (
          <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-bold text-ink-soft">
            {t("badgeFree")}
          </span>
        )}
      </div>

      {editable ? (
        <>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CATEGORY_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => push(preset.name)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                  preset.name === activePreset?.name
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-surface text-ink",
                )}
              >
                {categoryName(preset.name)}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={value}
            maxLength={MAX_CATEGORY_LENGTH}
            onChange={(event) => push(event.target.value)}
            placeholder={t("categoryPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            aria-label={t("categorySlotLabel", { slot })}
            className="mt-2 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink outline-none transition placeholder:text-ink-soft/40 focus:border-accent focus:ring-4 focus:ring-accent/15"
          />
        </>
      ) : (
        <p className="mt-1.5 text-sm font-bold">{categoryName(value)}</p>
      )}
    </div>
  );
}
