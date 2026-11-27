"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getPlayerProfile } from "@/lib/game/player";
import { getSupabase } from "@/lib/game/supabase";
import { ROOM_CODE_LENGTH, fetchRoomState, normalizeRoomCode } from "./api";
import type { MpPlayer, MpRoom, MpSubmission } from "./types";

export type RoomLoadStatus =
  | "loading"
  | "off"
  | "missing"
  | "error"
  /** Supabase answers, but the mp_* tables are not created yet. */
  | "unconfigured"
  | "ready";

export type RoomSnapshot = {
  status: RoomLoadStatus;
  room: MpRoom | null;
  players: MpPlayer[];
  submissions: MpSubmission[];
  me: MpPlayer | null;
};

const EMPTY: Omit<RoomSnapshot, "status"> = {
  room: null,
  players: [],
  submissions: [],
  me: null,
};

/**
 * One room, kept fresh by Supabase Realtime with a 3-second poll behind it
 * (realtime can drop on mobile networks without telling the page).
 */
export function useRoom(rawCode: string) {
  // Whatever the link contained, the room is addressed by its canonical code.
  const code = normalizeRoomCode(rawCode);
  const valid = code.length === ROOM_CODE_LENGTH;

  const [snapshot, setSnapshot] = useState<RoomSnapshot>({ status: "loading", ...EMPTY });
  // Generated and persisted on the first client render — before the nickname
  // gate or joinRoom can run — and empty only during server rendering.
  const [clientId] = useState(() =>
    typeof window === "undefined" ? "" : getPlayerProfile().id,
  );

  const alive = useRef(false);
  const busy = useRef(false);
  const reloadTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (!valid || !clientId || busy.current) return;
    busy.current = true;

    try {
      const state = await fetchRoomState(code, clientId);
      if (!alive.current) return;

      if (state === "off") {
        setSnapshot({ status: "off", ...EMPTY });
      } else if (state === "error") {
        // Keep the last good board on a dropped request.
        setSnapshot((previous) =>
          previous.room ? previous : { status: "error", ...EMPTY },
        );
      } else if (state === "unconfigured") {
        setSnapshot({ status: "unconfigured", ...EMPTY });
      } else if (state === null) {
        setSnapshot({ status: "missing", ...EMPTY });
      } else {
        setSnapshot({ status: "ready", ...state });
      }
    } finally {
      busy.current = false;
    }
  }, [clientId, code, valid]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);

    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase || !valid) return;

    const schedule = () => {
      if (reloadTimer.current !== null) window.clearTimeout(reloadTimer.current);
      reloadTimer.current = window.setTimeout(() => void refresh(), 250);
    };

    const channel = supabase
      .channel(`mp-room-${code}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mp_rooms", filter: `id=eq.${code}` },
        schedule,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mp_players", filter: `room_id=eq.${code}` },
        schedule,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mp_submissions", filter: `room_id=eq.${code}` },
        schedule,
      )
      .subscribe();

    return () => {
      if (reloadTimer.current !== null) window.clearTimeout(reloadTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [code, refresh, valid]);

  return { snapshot, clientId, refresh };
}
