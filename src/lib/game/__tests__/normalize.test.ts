import { describe, expect, it } from "vitest";
import { getStartingLetter, normalizeAnswer } from "../normalize";

describe("normalizeAnswer in Macedonian", () => {
  it("trims surrounding spaces and lowercases the word", () => {
    expect(normalizeAnswer("  Скопје  ", "mk")).toBe("скопје");
  });

  it("transliterates Latin input before comparing", () => {
    expect(normalizeAnswer("Skopje", "mk")).toBe("скопје");
    expect(normalizeAnswer("SKOPJE", "mk")).toBe("скопје");
  });

  it("drops punctuation and collapses inner spaces", () => {
    expect(normalizeAnswer("Црн   Дрим!", "mk")).toBe("црн дрим");
  });
});

describe("normalizeAnswer in English", () => {
  it("trims surrounding spaces and lowercases the word", () => {
    expect(normalizeAnswer("  LONDON ", "en")).toBe("london");
  });

  it("strips accents instead of transliterating", () => {
    expect(normalizeAnswer("Zürich", "en")).toBe("zurich");
    expect(normalizeAnswer("  Café  ", "en")).toBe("cafe");
  });

  it("drops punctuation and collapses inner spaces", () => {
    expect(normalizeAnswer("New   York!", "en")).toBe("new york");
    expect(normalizeAnswer("   ", "en")).toBe("");
  });
});

describe("getStartingLetter", () => {
  it("finds the Cyrillic starting letter after transliteration", () => {
    expect(getStartingLetter("Skopje", "mk")).toBe("С");
  });

  it("finds the Latin starting letter in English", () => {
    expect(getStartingLetter("cheetah", "en")).toBe("C");
    expect(getStartingLetter("Élan", "en")).toBe("E");
  });

  it("returns an empty string for an empty answer", () => {
    expect(getStartingLetter("   ", "en")).toBe("");
  });
});
