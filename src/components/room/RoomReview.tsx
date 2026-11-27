"use client";

import { cn } from "@/lib/cn";
import { LetterTile } from "@/components/game/LetterTile";
import { ROOM_POINTS, type AnswerBadge, type RoundAnswer, type ScoredRound } from "@/lib/room/scoring";
import type { MpRoom } from "@/lib/room/types";

const BADGES: Record<AnswerBadge, { label: string; className: string }> = {
  unique: { label: "Уникатен", className: "bg-emerald-100 text-emerald-800" },
  valid: { label: "Точен", className: "bg-emerald-50 text-emerald-700" },
  shared: { label: "Ист збор", className: "bg-orange-100 text-orange-900" },
  repeat: { label: "Повторен", className: "bg-orange-100 text-orange-900" },
  rejected: { label: "Неточно", className: "bg-bad/10 text-bad" },
  empty: { label: "Празно", className: "bg-line/60 text-ink-soft" },
};

type RoomReviewProps = {
  room: MpRoom;
  scored: ScoredRound;
  isHost: boolean;
  /** Vote for one exact cell: this submission's answer in this slot. */
  onApprove: (submissionId: string, slot: number) => void | Promise<void>;
  onNext: () => void | Promise<void>;
};

export function RoomReview({ room, scored, isHost, onApprove, onNext }: RoomReviewProps) {
  const lastRound = room.round >= room.totalRounds;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-6 pb-40 md:max-w-3xl md:px-8 lg:max-w-5xl">
      <header className="flex items-center gap-3">
        <LetterTile letter={room.letter ?? ""} />
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
            Рунда {room.round}/{room.totalRounds} · соба {room.id}
          </p>
          <h1 className="mt-0.5 text-2xl font-black tracking-tight">Резултати од рундата</h1>
          <p className="text-[11px] text-ink-soft">
            {scored.pending ? "Уште се проверуваат некои одговори…" : "Сите одговори се проверени"}
          </p>
        </div>
      </header>

      <section className="mt-4 rounded-2xl bg-ink p-4 text-paper">
        <div className="flex flex-wrap gap-1.5">
          {scored.byPlayer.map((player) => (
            <span
              key={player.playerId}
              className={cn(
                "inline-flex items-baseline gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold",
                player.isMe ? "bg-accent text-white" : "bg-paper/10 text-paper",
              )}
            >
              <span className="max-w-[7.5rem] truncate">{player.nickname}</span>
              <span className="font-mono font-black tabular-nums">+{player.roundPoints}</span>
            </span>
          ))}
        </div>
        <p className="mt-2.5 text-[10px] leading-relaxed text-paper/55">
          Овие поени се додаваат на вкупниот резултат кога домаќинот ќе ја затвори рундата.
        </p>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 lg:items-start">
        {scored.byCategory.map(({ category, answers }) => (
          <section key={category.slot} className="rounded-2xl border border-line bg-surface p-3.5">
            <h2 className="text-[10px] font-bold tracking-[0.12em] text-ink-soft uppercase">
              {category.name}
            </h2>
            <ul className="mt-2 divide-y divide-line/70">
              {answers.map((answer) => (
                <AnswerLine
                  key={`${category.slot}-${answer.playerId}`}
                  answer={answer}
                  onApprove={onApprove}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-3 rounded-2xl border border-line bg-surface p-3.5">
        <h2 className="text-[10px] font-bold tracking-[0.14em] text-ink-soft uppercase">
          Како се бодува
        </h2>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] leading-relaxed text-ink-soft">
          <li>🟩 {ROOM_POINTS.unique} — единствен точен во собата</li>
          <li>🟩 {ROOM_POINTS.valid} — точен, но и други имаат точен</li>
          <li>🟫 {ROOM_POINTS.shared} — ист збор со друг или повторен</li>
          <li>⬛ 0 — празно, неточно или погрешна буква</li>
        </ul>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-soft/80">
          Ако проверката одбие вистински одговор, другите играчи можат да го одобрат.
          Кога мнозинството ќе гласа, поените веднаш се пресметуваат повторно.
        </p>
      </section>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-3xl">
          {isHost ? (
            <>
              <button
                type="button"
                onClick={() => void onNext()}
                className="h-14 w-full rounded-2xl bg-accent px-4 text-[15px] font-bold text-white shadow-[0_6px_0_#3f2bb3] transition active:translate-y-0.5 active:shadow-[0_4px_0_#3f2bb3]"
              >
                {lastRound ? "Конечни резултати" : "Следна рунда"}
              </button>
              <p className="mt-2 text-center text-[11px] text-ink-soft">
                {lastRound
                  ? "Ова беше последната рунда."
                  : `Следи рунда ${room.round + 1} од ${room.totalRounds}.`}
              </p>
            </>
          ) : (
            <p className="pb-1 text-center text-[12px] font-semibold text-ink-soft">
              Чекаме домаќинот да продолжи…
            </p>
          )}
        </div>
      </footer>
    </div>
  );
}

function AnswerLine({
  answer,
  onApprove,
}: {
  answer: RoundAnswer;
  onApprove: (submissionId: string, slot: number) => void | Promise<void>;
}) {
  const badge = BADGES[answer.badge];
  const submissionId = answer.submissionId;

  return (
    <li className="py-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.1em] text-ink-soft uppercase">
            {answer.isMe ? "Ти" : answer.nickname}
          </p>
          <p
            className={cn(
              "mt-0.5 text-sm break-words",
              answer.text ? "font-medium text-ink" : "text-ink-soft/50",
            )}
          >
            {answer.text || "Нема одговор"}
          </p>
          {answer.approved ? (
            <p className="mt-0.5 text-[10px] font-semibold text-good">Одобрено од собата</p>
          ) : null}
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
            badge.className,
          )}
        >
          {badge.label}
        </span>
        <span className="w-9 shrink-0 text-right font-mono text-sm font-black tabular-nums">
          +{answer.points}
        </span>
      </div>

      {answer.canApprove && submissionId ? (
        <button
          type="button"
          onClick={() => void onApprove(submissionId, answer.slot)}
          className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-2.5 py-1 text-[10px] font-bold text-accent transition active:translate-y-0.5"
        >
          Одобри
          <span className="font-mono tabular-nums">
            {answer.approvalCount}/{answer.approvalsNeeded}
          </span>
        </button>
      ) : answer.badge === "rejected" && answer.approvalCount > 0 ? (
        <p className="mt-1 text-[10px] text-ink-soft">
          Гласови за одобрување:{" "}
          <span className="font-mono tabular-nums">
            {answer.approvalCount}/{answer.approvalsNeeded}
          </span>
        </p>
      ) : null}
    </li>
  );
}
