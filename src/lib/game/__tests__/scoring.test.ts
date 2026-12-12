import { describe, expect, it } from "vitest";
import type { Category } from "../types";
import { DAILY_CATEGORIES } from "../constants";
import { isEnglishDictionaryWord } from "../dictionaryEn";
import {
  applyDuplicates,
  computeSpeedBonus,
  scoreAnswers,
  totalWithBonus,
} from "../scoring";
import { scoreRound } from "@/lib/room/scoring";
import type { MpPlayer, MpRoom, MpSubmission } from "@/lib/room/types";

const COUNTRY: readonly Category[] = [{ id: "drzava", name: "Држава" }];
const TWO_CATEGORIES: readonly Category[] = [
  { id: "grad", name: "Град" },
  { id: "rastenie", name: "Растение" },
];

const ENGLISH_ROUND = {
  drzava: "Canada",
  grad: "Chicago",
  reka: "Colorado",
  planina: "Carpathians",
  rastenie: "Cabbage",
  zivotno: "cheetah",
};

describe("scoreAnswers in Macedonian", () => {
  it("accepts a word from the local dictionary", () => {
    const [answer] = scoreAnswers({ drzava: "Данска" }, "Д", COUNTRY, "mk");

    expect(answer.tier).toBe("valid");
    expect(answer.points).toBe(10);
    expect(answer.reason).toBe("match");
    expect(answer.needsVerification).toBe(false);
  });

  it("gives zero points for an empty answer", () => {
    const [answer] = scoreAnswers({}, "Д", COUNTRY, "mk");

    expect(answer.tier).toBe("miss");
    expect(answer.points).toBe(0);
    expect(answer.reason).toBe("empty");
  });

  it("gives zero points for the wrong starting letter", () => {
    const [answer] = scoreAnswers({ drzava: "Данска" }, "Е", COUNTRY, "mk");

    expect(answer.tier).toBe("miss");
    expect(answer.points).toBe(0);
    expect(answer.reason).toBe("wrong-letter");
  });
});

describe("scoreAnswers in English", () => {
  it("scores a full round from the built-in English dictionary", () => {
    const results = scoreAnswers(ENGLISH_ROUND, "C", DAILY_CATEGORIES, "en");

    expect(results).toHaveLength(6);
    for (const answer of results) {
      expect(answer.tier).toBe("valid");
      expect(answer.points).toBe(10);
      expect(answer.reason).toBe("match");
      expect(answer.needsVerification).toBe(false);
    }

    const bonus = computeSpeedBonus(results, 30_000);
    expect(bonus).toBe(10);
    expect(totalWithBonus(results, bonus)).toBe(70);
  });

  it("finds common words offline, spacing and case aside", () => {
    expect(isEnglishDictionaryWord("rastenie", "Cabbage")).toBe(true);
    expect(isEnglishDictionaryWord("zivotno", "cheetah")).toBe(true);
    expect(isEnglishDictionaryWord("grad", "new york")).toBe(true);
    expect(isEnglishDictionaryWord("rastenie", "Cabbagge")).toBe(false);
  });

  it("sends an unknown word to the check instead of scoring it", () => {
    const [answer] = scoreAnswers({ zivotno: "Cthulhu" }, "C", [{ id: "zivotno", name: "Animal" }], "en");

    expect(answer.points).toBe(0);
    expect(answer.tier).toBe("miss");
    expect(answer.needsVerification).toBe(true);
  });

  it("marks a one-letter answer as invalid", () => {
    const [answer] = scoreAnswers({ grad: "C" }, "C", [{ id: "grad", name: "City" }], "en");

    expect(answer.tier).toBe("invalid");
    expect(answer.points).toBe(0);
    expect(answer.reason).toBe("too-short");
  });

  it("gives 5 points to the same word used in two categories", () => {
    // "Orange" is both a real city and a plant, so both answers are known.
    const results = applyDuplicates(
      scoreAnswers({ grad: "Orange", rastenie: "Orange" }, "O", TWO_CATEGORIES, "en"),
    );

    expect(results[0].tier).toBe("valid");
    expect(results[0].points).toBe(10);
    expect(results[1].tier).toBe("duplicate");
    expect(results[1].points).toBe(5);
  });
});

/* -------------------------------------------------------------------------- */
/* Multiplayer: two players in one room                                       */
/* -------------------------------------------------------------------------- */

const ROOM_CATEGORIES = [
  { slot: 1, name: "Град", classicId: "grad" as const },
  { slot: 2, name: "Држава", classicId: "drzava" as const },
];

function player(id: string, nickname: string): MpPlayer {
  return { id, clientId: `client-${id}`, nickname, score: 0, filledCount: 0, answers: {} };
}

function submission(id: string, answer: string | null): MpSubmission {
  return {
    id,
    round: 1,
    clientId: `client-${id}`,
    nickname: id,
    answers:
      answer === null
        ? {}
        : { "1": { text: answer, normalized: answer.toLowerCase(), valid: true } },
    approvals: {},
  };
}

function room(): MpRoom {
  return {
    id: "ABCDE",
    hostClientId: "client-p1",
    status: "review",
    categories: ROOM_CATEGORIES,
    totalRounds: 1,
    round: 1,
    letter: "C",
    usedLetters: ["C"],
    roundStartedAt: null,
    stopTriggeredBy: null,
    stopDeadline: null,
  };
}

describe("scoreRound in multiplayer", () => {
  it("gives 20 points to the only correct answer in the room", () => {
    const scored = scoreRound({
      room: room(),
      players: [player("p1", "Ana"), player("p2", "Boris")],
      submissions: [submission("p1", "Chicago"), submission("p2", null)],
      meClientId: "client-p1",
    });

    const cityAnswers = scored.byCategory.find((item) => item.category.slot === 1)?.answers ?? [];
    const mine = cityAnswers.find((answer) => answer.playerId === "p1");

    expect(mine?.badge).toBe("unique");
    expect(mine?.points).toBe(20);
  });

  it("gives 5 points to both players when they write the same word", () => {
    const scored = scoreRound({
      room: room(),
      players: [player("p1", "Ana"), player("p2", "Boris")],
      submissions: [submission("p1", "Chicago"), submission("p2", "Chicago")],
      meClientId: "client-p1",
    });

    const cityAnswers = scored.byCategory.find((item) => item.category.slot === 1)?.answers ?? [];
    const mine = cityAnswers.find((answer) => answer.playerId === "p1");

    expect(mine?.badge).toBe("shared");
    expect(mine?.points).toBe(5);
  });
});
