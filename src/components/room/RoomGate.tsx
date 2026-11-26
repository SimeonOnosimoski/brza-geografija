"use client";

import { useState } from "react";
import { useSyncExternalStore } from "react";
import {
  MAX_NICKNAME_LENGTH,
  getNicknameServerSnapshot,
  getNicknameSnapshot,
  getPlayerProfile,
  normalizeNickname,
  subscribeNickname,
  updateNickname,
} from "@/lib/game/player";
import { apiErrorMessage, joinRoom } from "@/lib/room/api";

const ERRORS: Record<string, string> = {
  off: "Игрите во живо не се достапни во ова издание.",
  network: "Врската е слаба — обиди се повторно.",
  "not-found": "Нема соба со тој код.",
  "in-progress": "Играта во оваа соба е во тек. Влези кога ќе заврши рундата.",
  schema: "Табелите за соба не се создадени — изврши supabase/schema.sql.",
};

type RoomGateProps = {
  code: string;
  onJoined: () => Promise<void> | void;
};

/** Shown when a shared link is opened before this browser joined the room. */
export function RoomGate({ code, onJoined }: RoomGateProps) {
  // Stored nickname: empty on the server, filled in after hydration.
  const nickname = useSyncExternalStore(
    subscribeNickname,
    getNicknameSnapshot,
    getNicknameServerSnapshot,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async () => {
    const name = normalizeNickname(nickname);
    setBusy(true);
    setError(null);

    const result = await joinRoom(code, getPlayerProfile().id, name);

    setBusy(false);
    if (!result.ok) {
      setError(apiErrorMessage(result, ERRORS));
      return;
    }

    updateNickname(name);
    await onJoined();
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-3xl border border-line bg-surface p-5">
        <p className="text-[10px] font-bold tracking-[0.18em] text-ink-soft uppercase">
          Соба во живо
        </p>
        <p className="mt-2 font-mono text-4xl font-black tracking-[0.22em]">{code}</p>
        <h1 className="mt-3 text-lg font-black tracking-tight">Влези во собата</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
          Избери како ќе те видат другите играчи. Истата буква за сите, прв „СТОП!“.
        </p>

        <label
          htmlFor="gate-nickname"
          className="mt-4 flex items-baseline justify-between gap-2 text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase"
        >
          Твој прекар
          <span className="font-mono text-[10px] font-semibold text-ink-soft/50 tabular-nums">
            {nickname.length}/{MAX_NICKNAME_LENGTH}
          </span>
        </label>
        <input
          id="gate-nickname"
          type="text"
          value={nickname}
          maxLength={MAX_NICKNAME_LENGTH}
          onChange={(event) => updateNickname(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void handleJoin();
          }}
          autoComplete="nickname"
          spellCheck={false}
          placeholder=""
          className="mt-2 h-12 w-full rounded-xl border border-line bg-paper px-3.5 text-base font-medium text-ink shadow-sm outline-none transition placeholder:text-ink-soft/40 focus:border-accent focus:ring-4 focus:ring-accent/15"
        />

        {error ? (
          <p role="alert" className="mt-2 text-[11px] font-semibold text-bad">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          onClick={handleJoin}
          disabled={busy}
          className="mt-4 h-13 w-full rounded-2xl bg-accent px-4 py-3.5 text-[15px] font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3] disabled:opacity-60"
        >
          {busy ? "Се влегува…" : "Влези"}
        </button>
      </div>
    </div>
  );
}
