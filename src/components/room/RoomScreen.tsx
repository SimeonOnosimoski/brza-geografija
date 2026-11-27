"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ROOM_CODE_LENGTH,
  advanceRoom,
  approveAnswer,
  ensureMissingSubmissions,
  normalizeRoomCode,
  pushProgress,
  rerollLetter,
  restartRoom,
  setRoomStatus,
  startRoom,
  submitRound,
  triggerStop,
  updateRoomCategories,
  updateRoomRounds,
  updateSubmissionValidity,
} from "@/lib/room/api";
import { REROLL_WINDOW_MS, STOP_SECONDS } from "@/lib/room/categories";
import { countFilled, scoreRound } from "@/lib/room/scoring";
import type { RoomCategory } from "@/lib/room/types";
import { hasPendingAnswers, resolveSubmissions } from "@/lib/room/verify";
import { useRoom } from "@/lib/room/useRoom";
import { LobbyScreen } from "./LobbyScreen";
import { PodiumScreen } from "./PodiumScreen";
import { RoomGate } from "./RoomGate";
import { RoomReview } from "./RoomReview";
import { RoundScreen } from "./RoundScreen";

/**
 * The whole „Играј со пријатели“ flow for one room code.
 *
 * Lobby -> playing (first СТОП! starts a 10 s freeze) -> review -> podium, with
 * the host advancing each round. Everything durable lives in Supabase; this
 * component only keeps the local answer draft and a copy of the room.
 */
export function RoomScreen({ code }: { code: string }) {
  // A link may be lowercase or padded; everything below uses the canonical code.
  const roomCode = normalizeRoomCode(code);
  const validCode = roomCode.length === ROOM_CODE_LENGTH;
  const { snapshot, refresh } = useRoom(roomCode);
  const { room, players, submissions, me } = snapshot;
  const isHost = Boolean(room && me && room.hostClientId === me.clientId);

  // The draft is tagged with the round and the letter: a new round, or a
  // re-rolled letter inside the same round, simply reads as empty again.
  const [draft, setDraft] = useState<{
    key: string;
    letter: string | null;
    answers: Record<string, string>;
  }>({ key: "", letter: null, answers: {} });
  const [now, setNow] = useState(() => Date.now());
  /** Round key (id:round) whose answers this client already sent. */
  const [submittedRound, setSubmittedRound] = useState<string | null>(null);

  /** Newest draft, readable from the timer without waiting for a render. */
  const answersRef = useRef<Record<string, string>>({});
  const submittedRef = useRef<string | null>(null);
  const closedRef = useRef<string | null>(null);
  const verifiedRef = useRef(new Set<string>());
  /** Last payload pushed to mp_players, so polling does not rewrite it. */
  const pushedRef = useRef("");

  const roundKey = room ? `${room.id}:${room.round}` : "";
  const answers = useMemo(
    () =>
      draft.key === roundKey && draft.letter === (room?.letter ?? null) ? draft.answers : {},
    [draft, room?.letter, roundKey],
  );

  // Declared before the submit effect below, so the ref is already current
  // when the countdown expires in the same commit as a keystroke.
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const playing = room?.status === "playing";
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [playing, room?.round]);

  const deadline = room?.stopDeadline ? Date.parse(room.stopDeadline) : null;
  const frozen = deadline !== null;
  const deadlinePassed = deadline !== null && now >= deadline;

  /** Only my own submission (or the clock) may lock my fields. */
  const hasSubmitted =
    submittedRound === roundKey ||
    Boolean(
      room &&
        me &&
        submissions.some(
          (submission) => submission.round === room.round && submission.clientId === me.clientId,
        ),
    );

  // Keep filled_count (and the host's fallback copy) in sync while typing.
  useEffect(() => {
    if (!room || !me || room.status !== "playing") return;

    const filled = countFilled(answers, room.categories);
    const signature = `${room.id}:${room.round}:${frozen ? "frozen" : "live"}:${filled}:${JSON.stringify(answers)}`;
    if (pushedRef.current === signature) return;

    const push = () => {
      if (pushedRef.current === signature) return;
      pushedRef.current = signature;
      void pushProgress(room.id, me.clientId, filled, answers);
    };

    // Still debounced during the countdown: unsubmitted players keep typing.
    const timer = setTimeout(push, 500);
    return () => clearTimeout(timer);
  }, [answers, frozen, me, room]);

  /**
   * Sends this player's answers exactly once per round. It always reads
   * `answersRef`, so whatever was typed in the final second is included.
   */
  const sendAnswers = useCallback(async () => {
    if (!room || !me) return;

    const key = `${room.id}:${room.round}:${me.clientId}`;
    if (submittedRef.current === key) return;
    submittedRef.current = key;

    const result = await submitRound(room, me, answersRef.current);
    if (result.ok) setSubmittedRound(roundKey);
    await refresh();
  }, [me, refresh, room, roundKey]);

  // The 10 s countdown is over: auto-submit immediately, nothing is lost.
  useEffect(() => {
    if (!room || !me || !deadlinePassed) return;
    if (room.status !== "playing" && room.status !== "review") return;
    void sendAnswers();
  }, [deadlinePassed, me, room, sendAnswers]);

  // Host: once the grace period after the deadline ends, open the review.
  useEffect(() => {
    if (!isHost || !room || room.status !== "playing" || deadline === null) return;
    if (now < deadline + 2000) return;

    const key = `${room.id}:${room.round}`;
    if (closedRef.current === key) return;
    closedRef.current = key;

    void (async () => {
      await ensureMissingSubmissions(room, players, submissions);
      await setRoomStatus(room.id, "review");
      await refresh();
    })();
  }, [deadline, isHost, now, players, refresh, room, submissions]);

  // Host: every player must appear in the table, even after a disconnect.
  useEffect(() => {
    if (!isHost || !room || room.status !== "review") return;
    void ensureMissingSubmissions(room, players, submissions);
  }, [isHost, players, room, submissions]);

  // Dictionary + one batched /api/verify request for the whole round, written
  // back per submission. Firing one call per player × answer is what used to
  // hit the free tier's rate limit and drop verdicts.
  useEffect(() => {
    if (!room || room.status !== "review" || !me) return;

    const batch = submissions.filter(
      (submission) =>
        submission.round === room.round &&
        hasPendingAnswers(submission) &&
        (submission.clientId === me.clientId || isHost) &&
        !verifiedRef.current.has(submission.id),
    );
    if (batch.length === 0) return;

    for (const submission of batch) verifiedRef.current.add(submission.id);

    void (async () => {
      const resolved = await resolveSubmissions(room, batch);
      for (const item of resolved) {
        await updateSubmissionValidity(item.id, item.answers);
      }
    })();
  }, [isHost, me, room, submissions]);

  const scored = useMemo(() => {
    if (!room || room.status !== "review" || !me) return null;
    return scoreRound({ room, players, submissions, meClientId: me.clientId });
  }, [me, players, room, submissions]);

  const handleAnswer = (slot: string, value: string) => {
    const next = { ...answers, [slot]: value };
    answersRef.current = next;
    setDraft({ key: roundKey, letter: room?.letter ?? null, answers: next });
  };

  /** Host: only in the first seconds, before anyone typed or stopped the clock. */
  const canReroll = (() => {
    if (!room || !isHost || room.status !== "playing") return false;
    if (room.stopTriggeredBy !== null || room.stopDeadline !== null) return false;
    if (!room.roundStartedAt) return false;
    if (now - Date.parse(room.roundStartedAt) >= REROLL_WINDOW_MS) return false;
    return !submissions.some((submission) => submission.round === room.round);
  })();

  const handleReroll = async () => {
    if (!room) return;
    await rerollLetter(room);
    await refresh();
  };

  /** First СТОП!: my answers are sent and frozen, everyone else keeps typing. */
  const handleStop = async () => {
    if (!room || !me || frozen) return;
    await triggerStop(room.id, me.nickname, STOP_SECONDS);
    await sendAnswers();
    await refresh();
  };

  const handleSaveCategories = async (categories: RoomCategory[]) => {
    if (!room) return;
    await updateRoomCategories(room.id, categories);
    await refresh();
  };

  const handleSaveRounds = async (rounds: number) => {
    if (!room) return;
    await updateRoomRounds(room.id, rounds);
    await refresh();
  };

  const handleStart = async () => {
    if (!room) return;
    await startRoom(room);
    await refresh();
  };

  /** The vote goes to one answer: this player, this category. */
  const handleApprove = async (submissionId: string, slot: number) => {
    if (!me) return;
    await approveAnswer(submissionId, String(slot), me.clientId);
    await refresh();
  };

  const handleNext = async () => {
    if (!room || !scored) return;
    const scores = new Map(scored.byPlayer.map((player) => [player.playerId, player.roundPoints]));
    await advanceRoom({ room, players, scores });
    await refresh();
  };

  const handleRestart = async () => {
    if (!room) return;
    verifiedRef.current.clear();
    submittedRef.current = null;
    setSubmittedRound(null);
    closedRef.current = null;
    await restartRoom(room);
    await refresh();
  };

  if (snapshot.status === "off") {
    return (
      <RoomNotice
        title="Собата не е достапна"
        text="Игрите во живо бараат Supabase врска, која не е поставена во ова издание. Дневниот предизвик работи нормално."
      />
    );
  }

  if (snapshot.status === "unconfigured") {
    return (
      <RoomNotice
        title="Собите не се подготвени"
        text="Табелите за игра со пријатели сè уште не се создадени во базата. Изврши го supabase/schema.sql во Supabase SQL Editor, па отвори ја собата повторно."
      />
    );
  }

  if (snapshot.status === "missing" || !validCode) {
    return (
      <RoomNotice
        title="Собата не постои или веќе завршила"
        text="Провери го кодот од линкот. Собата можеби е избришана или играта во неа веќе завршила — прашај го домаќинот за нов линк."
      />
    );
  }

  if (snapshot.status === "error") {
    return (
      <RoomNotice
        title="Врската е слаба"
        text="Не успеавме да ја вчитаме собата. Обиди се повторно за неколку секунди."
      />
    );
  }

  if (snapshot.status === "loading" || !room) {
    return (
      <div className="grid min-h-dvh place-items-center px-6">
        <p className="text-sm font-semibold text-ink-soft">Се вчитува собата…</p>
      </div>
    );
  }

  if (!me) {
    // A finished room can still be read from the database, but a newcomer has
    // nothing to do there: joining would just land on someone else's podium.
    if (room.status === "finished") {
      return (
        <RoomNotice
          title="Собата не постои или веќе завршила"
          text="Оваа игра веќе заврши. Барај нов линк од домаќинот за нова игра."
        />
      );
    }

    return <RoomGate code={room.id} onJoined={refresh} />;
  }

  if (room.status === "lobby") {
    return (
      <LobbyScreen
        room={room}
        players={players}
        me={me}
        isHost={isHost}
        onSaveCategories={handleSaveCategories}
        onSaveRounds={handleSaveRounds}
        onStart={handleStart}
      />
    );
  }

  if (room.status === "playing") {
    return (
      <RoundScreen
        room={room}
        players={players}
        me={me}
        answers={answers}
        now={now}
        hasSubmitted={hasSubmitted}
        canReroll={canReroll}
        onReroll={handleReroll}
        onAnswerChange={handleAnswer}
        onStop={handleStop}
        onSubmit={sendAnswers}
      />
    );
  }

  if (room.status === "review" && scored) {
    return (
      <RoomReview
        room={room}
        scored={scored}
        isHost={isHost}
        onApprove={handleApprove}
        onNext={handleNext}
      />
    );
  }

  return (
    <PodiumScreen
      room={room}
      players={players}
      me={me}
      isHost={isHost}
      onRestart={handleRestart}
    />
  );
}

function RoomNotice({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-md place-items-center px-4">
      <div className="rounded-3xl border border-line bg-surface p-5">
        <h1 className="text-lg font-black tracking-tight">{title}</h1>
        <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">{text}</p>
        <Link
          href="/"
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-accent px-4 text-sm font-bold text-white"
        >
          Назад на почетна
        </Link>
      </div>
    </div>
  );
}
