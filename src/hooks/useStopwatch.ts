"use client";

import { useEffect, useState } from "react";
import { MAX_ELAPSED_SECONDS } from "@/lib/game/constants";

const MAX_ELAPSED_MS = MAX_ELAPSED_SECONDS * 1000;

/**
 * Elapsed time since `startedAt`, counted up from the stored timestamp rather
 * than from mount time, so refreshing the page keeps the clock running where it
 * was instead of restarting it. There is no deadline: the round ends only when
 * the player taps the finish button.
 */
export function useStopwatch(startedAt: number | null, tickMs = 250): number {
  const [elapsedMs, setElapsedMs] = useState(() =>
    startedAt == null ? 0 : Math.min(MAX_ELAPSED_MS, Math.max(0, Date.now() - startedAt)),
  );

  useEffect(() => {
    if (startedAt == null) return;

    const update = () => {
      setElapsedMs(Math.min(MAX_ELAPSED_MS, Math.max(0, Date.now() - startedAt)));
    };

    update();
    const interval = window.setInterval(update, tickMs);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") update();
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [startedAt, tickMs]);

  return elapsedMs;
}
