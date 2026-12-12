"use client";

import { useRef } from "react";
import type { ChangeEvent } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { transliterate } from "@/lib/game/transliterate";

type AnswerFieldProps = {
  id: string;
  label: string;
  value: string;
  letter: string;
  autoFocus?: boolean;
  /** Frozen once the round is stopped or the answers are submitted. */
  disabled?: boolean;
  /** "next" for every field but the last, "done" on the last one. */
  enterKeyHint?: "next" | "done";
  onValueChange: (value: string) => void;
  onEnter?: () => void;
};

export function AnswerField({
  id,
  label,
  value,
  letter,
  autoFocus,
  disabled,
  enterKeyHint = "next",
  onValueChange,
  onEnter,
}: AnswerFieldProps) {
  const { language, t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    // English answers are clean Latin text: no transliteration while typing.
    if (language === "en") {
      onValueChange(event.currentTarget.value);
      return;
    }

    const element = event.currentTarget;
    const rawValue = element.value;
    const caret = element.selectionStart ?? rawValue.length;
    const converted = transliterate(rawValue, { keepPendingDigraph: true });

    if (converted !== rawValue) {
      const caretAfter = transliterate(rawValue.slice(0, caret), {
        keepPendingDigraph: true,
      }).length;

      window.requestAnimationFrame(() => {
        const node = inputRef.current;
        if (!node) return;
        node.setSelectionRange(caretAfter, caretAfter);
      });
    }

    onValueChange(converted);
  };

  // A pending digraph ("s" waiting to become the Cyrillic "sh") resolves when
  // the field loses focus, so the stored answer is always clean Cyrillic.
  const handleBlur = () => {
    if (language === "en") return;
    const converted = transliterate(value);
    if (converted !== value) onValueChange(converted);
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-soft">
          {label}
        </span>
        <span aria-hidden="true" className="text-[11px] font-semibold text-ink-soft/40">
          {letter}…
        </span>
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onEnter?.();
          }
        }}
        autoFocus={autoFocus}
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        placeholder={t("answerPlaceholder", { label, letter })}
        className="h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base font-medium text-ink shadow-sm outline-none transition placeholder:font-normal placeholder:text-ink-soft/40 focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:bg-paper disabled:text-ink-soft"
      />
    </div>
  );
}
