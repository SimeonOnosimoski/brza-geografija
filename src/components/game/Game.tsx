"use client";

import { useLanguage } from "@/hooks/useLanguage";
import { useDailyChallenge } from "@/hooks/useDailyChallenge";
import { DailyIntroScreen } from "./DailyIntroScreen";
import { PlayScreen } from "./PlayScreen";
import { ReviewScreen } from "./ReviewScreen";
import { VerifyingScreen } from "./VerifyingScreen";

export function Game() {
  const { t } = useLanguage();
  const { state, startChallenge, setAnswer, finishChallenge } = useDailyChallenge();

  if (state.phase === "playing" && state.session) {
    return (
      <PlayScreen
        key={state.session.dateKey}
        session={state.session}
        onAnswerChange={setAnswer}
        onFinish={finishChallenge}
      />
    );
  }

  if (state.phase === "verifying" && state.session) {
    return <VerifyingScreen letter={state.session.letter} />;
  }

  if (state.phase === "results" && state.session) {
    return <ReviewScreen session={state.session} submission={state.submission.status} />;
  }

  if (state.phase === "intro") {
    return <DailyIntroScreen onStart={startChallenge} />;
  }

  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <p className="text-sm font-semibold text-ink-soft">{t("loadingChallenge")}</p>
    </div>
  );
}
