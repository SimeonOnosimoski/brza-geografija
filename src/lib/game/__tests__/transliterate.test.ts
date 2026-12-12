import { describe, expect, it } from "vitest";
import { transliterate } from "../transliterate";

describe("transliterate", () => {
  it("converts plain Latin letters to Cyrillic", () => {
    expect(transliterate("skopje")).toBe("скопје");
    expect(transliterate("voda")).toBe("вода");
  });

  it.each([
    ["lj", "љ"],
    ["nj", "њ"],
    ["dz", "ѕ"],
    ["dž", "џ"],
    ["š", "ш"],
    ["č", "ч"],
    ["ž", "ж"],
  ])("converts %s to %s", (latin, cyrillic) => {
    expect(transliterate(latin)).toBe(cyrillic);
  });

  it("keeps the capital letter of a digraph", () => {
    expect(transliterate("Ljubljana")).toBe("Љубљана");
    expect(transliterate("Njegoš")).toBe("Његош");
  });

  it("reads a three-letter digraph before the two-letter one", () => {
    expect(transliterate("dzh")).toBe("џ");
    expect(transliterate("dzvezda")).toBe("ѕвезда");
  });

  it("passes Cyrillic, digits and punctuation through unchanged", () => {
    expect(transliterate("Скопје 2026!")).toBe("Скопје 2026!");
  });

  it("leaves a pending digraph while typing", () => {
    expect(transliterate("l", { keepPendingDigraph: true })).toBe("l");
    expect(transliterate("l")).toBe("л");
  });
});
