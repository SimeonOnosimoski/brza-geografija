"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import {
  MAX_NICKNAME_LENGTH,
  getNicknameServerSnapshot,
  getNicknameSnapshot,
  getPlayerProfile,
  normalizeNickname,
  subscribeNickname,
  updateNickname,
} from "@/lib/game/player";
import {
  ROOM_CODE_LENGTH,
  apiErrorMessage,
  createRoom,
  isMultiplayerEnabled,
  joinRoom,
  normalizeRoomCode,
} from "@/lib/room/api";

export function MultiplayerEntry() {
  const router = useRouter();
  const { language, t } = useLanguage();
  const enabled = isMultiplayerEnabled();
  // Same stored nickname as the daily leaderboard, so it is typed once.
  const nickname = useSyncExternalStore(
    subscribeNickname,
    getNicknameSnapshot,
    getNicknameServerSnapshot,
  );
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const errors: Record<string, string> = {
    off: t("errorOff"),
    network: t("errorNetwork"),
    "not-found": t("errorNotFound"),
    "in-progress": t("errorInProgress"),
    code: t("errorCode"),
    schema: t("errorSchema"),
  };

  if (!enabled) {
    return (
      <p className="mt-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
        {t("roomsNeedSupabase")}
      </p>
    );
  }

  const handleCreate = async () => {
    const name = normalizeNickname(nickname);
    setBusy("create");
    setError(null);

    const result = await createRoom(name, getPlayerProfile().id);

    setBusy(null);
    if (!result.ok) {
      setError(apiErrorMessage(result, errors, language));
      return;
    }
    if (!result.code) {
      setError(errors.code);
      return;
    }

    updateNickname(name);
    router.push(`/room/${result.code}`);
  };

  const handleJoin = async () => {
    const clean = normalizeRoomCode(code);
    if (clean.length !== ROOM_CODE_LENGTH) {
      setError(t("codeLength", { count: ROOM_CODE_LENGTH }));
      return;
    }

    const name = normalizeNickname(nickname);
    setBusy("join");
    setError(null);

    const result = await joinRoom(clean, getPlayerProfile().id, name);

    setBusy(null);
    if (!result.ok) {
      setError(apiErrorMessage(result, errors, language));
      return;
    }

    updateNickname(name);
    router.push(`/room/${clean}`);
  };

  return (
    <div className="mt-3 space-y-2">
      <label
        htmlFor="room-nickname"
        className="flex items-baseline justify-between gap-2 text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase"
      >
        {t("roomNickname")}
        <span className="font-mono text-[10px] font-semibold text-ink-soft/50 tabular-nums">
          {nickname.length}/{MAX_NICKNAME_LENGTH}
        </span>
      </label>
      <input
        id="room-nickname"
        type="text"
        value={nickname}
        maxLength={MAX_NICKNAME_LENGTH}
        onChange={(event) => updateNickname(event.target.value)}
        autoComplete="nickname"
        spellCheck={false}
        placeholder=""
        className="h-12 w-full rounded-xl border border-line bg-paper px-3.5 text-base font-medium text-ink shadow-sm outline-none transition placeholder:text-ink-soft/40 focus:border-accent focus:ring-4 focus:ring-accent/15"
      />

      <button
        type="button"
        onClick={handleCreate}
        disabled={busy !== null}
        className="h-12 w-full rounded-xl bg-accent px-4 text-sm font-bold text-white shadow-[0_4px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_3px_0_#3f2bb3] disabled:opacity-60"
      >
        {busy === "create" ? t("creatingRoom") : t("createRoom")}
      </button>

      <div className="flex items-stretch gap-2 pt-0.5">
        <input
          type="text"
          inputMode="text"
          value={code}
          onChange={(event) => setCode(normalizeRoomCode(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === "Enter") void handleJoin();
          }}
          maxLength={ROOM_CODE_LENGTH}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t("roomCodeLabel")}
          placeholder="BG49K"
          className="h-12 w-32 rounded-xl border border-line bg-paper px-3 text-center font-mono text-base font-bold tracking-[0.28em] text-ink uppercase shadow-sm outline-none transition placeholder:tracking-[0.28em] placeholder:text-ink-soft/30 focus:border-accent focus:ring-4 focus:ring-accent/15"
        />
        <button
          type="button"
          onClick={handleJoin}
          disabled={busy !== null}
          className="h-12 flex-1 rounded-xl border border-ink/15 bg-paper px-4 text-sm font-bold text-ink transition active:translate-y-0.5 disabled:opacity-60"
        >
          {busy === "join" ? t("joining") : t("joinWithCode")}
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-[11px] font-semibold text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}
