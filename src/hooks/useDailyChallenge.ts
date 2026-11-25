"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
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
 * Owns the single daily attempt: hydration from localStorage, live answers,
 * finishing and persistence. Screens stay free of storage concerns.
 */
export function useDailyChallenge() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    hydrate();
  }, []);

  const startChallenge = useCallback(() => {
    startChallengeAction();
  }, []);

  const setAnswer = useCallback((categoryId: string, text: string) => {
    setAnswerAction(categoryId, text);
  }, []);

  const finishChallenge = useCallback(() => {
    finishChallengeAction();
  }, []);

  return { state, startChallenge, setAnswer, finishChallenge };
}
