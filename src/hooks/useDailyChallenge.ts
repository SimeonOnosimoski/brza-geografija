"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import {
  finishChallenge as finishChallengeAction,
  getServerSnapshot,
  getSnapshot,
  hydrate,
  setAnswer as setAnswerAction,
  startChallenge as startChallengeAction,
  subscribe,
} from "@/lib/game/dailyStore";

/**
 * Owns the daily attempt for the current language: hydration from
 * localStorage, live answers, finishing and persistence. Screens stay free of
 * storage concerns.
 */
export function useDailyChallenge() {
  const { language } = useLanguage();

  const readSnapshot = useCallback(() => getSnapshot(language), [language]);
  const readServerSnapshot = useCallback(() => getServerSnapshot(language), [language]);
  const state = useSyncExternalStore(subscribe, readSnapshot, readServerSnapshot);

  useEffect(() => {
    hydrate(language);
  }, [language]);

  const startChallenge = useCallback(() => {
    startChallengeAction(language);
  }, [language]);

  const setAnswer = useCallback(
    (categoryId: string, text: string) => {
      setAnswerAction(language, categoryId, text);
    },
    [language],
  );

  const finishChallenge = useCallback(() => {
    finishChallengeAction(language);
  }, [language]);

  return { state, startChallenge, setAnswer, finishChallenge };
}
