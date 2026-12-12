"use client";

import { useLanguage } from "@/hooks/useLanguage";
import { LetterTile } from "./LetterTile";

/** Shown while /api/verify checks answers the local dictionary did not know. */
export function VerifyingScreen({ letter }: { letter: string }) {
  const { t } = useLanguage();

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-4 pb-24 text-center">
      <LetterTile letter={letter} />
      <p className="mt-6 text-lg font-bold">{t("checkingAnswers")}</p>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-soft">
        {t("checkingAnswersText")}
      </p>
      <div className="mt-6 flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent"
            style={{ animationDelay: `${index * 150}ms` }}
          />
        ))}
      </div>
    </div>
  );
}
