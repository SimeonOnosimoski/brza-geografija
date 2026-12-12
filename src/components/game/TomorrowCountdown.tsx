"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { formatCountdown, getMsUntilNextChallenge } from "@/lib/game/daily";

export function TomorrowCountdown() {
  const { t } = useLanguage();
  const [remainingMs, setRemainingMs] = useState(() => getMsUntilNextChallenge());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setRemainingMs(getMsUntilNextChallenge());
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  return (
    <section className="mt-4 rounded-2xl border border-line bg-surface p-4">
      <p className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
        {t("nextChallenge")}
      </p>
      <p className="mt-1 font-mono text-2xl font-black tabular-nums text-ink">
        {formatCountdown(remainingMs)}
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{t("nextChallengeText")}</p>
    </section>
  );
}
