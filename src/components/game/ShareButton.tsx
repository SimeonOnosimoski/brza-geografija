"use client";

import { useEffect, useRef, useState } from "react";
import { copyToClipboard } from "@/lib/clipboard";

export function ShareButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    const ok = await copyToClipboard(text);
    if (!ok) return;

    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="h-14 w-full rounded-2xl bg-accent text-base font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3]"
      >
        Сподели резултат
      </button>

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4">
        {copied ? (
          <span className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper shadow-lg">
            Копирано!
          </span>
        ) : null}
      </div>
    </>
  );
}
