/**
 * Latin -> Macedonian Cyrillic transliteration for players typing on an
 * English keyboard.
 *
 * Supports both proper Macedonian Latin (č, ć, š, ž, đ) and plain ASCII
 * digraphs (sh, ch, zh, dj, gj, kj, lj, nj, dz, dzh), so "skopje" becomes
 * "скопје" and "dzvezda" becomes "ѕвезда".
 */
const DIGRAPHS: ReadonlyArray<readonly [string, string]> = [
  ["dzh", "џ"],
  ["lj", "љ"],
  ["nj", "њ"],
  ["dž", "џ"],
  ["dz", "ѕ"],
  ["sh", "ш"],
  ["ch", "ч"],
  ["zh", "ж"],
  ["dj", "ѓ"],
  ["gj", "ѓ"],
  ["kj", "ќ"],
];

const SINGLE_LETTERS: Readonly<Record<string, string>> = {
  a: "а",
  b: "б",
  c: "ц",
  d: "д",
  e: "е",
  f: "ф",
  g: "г",
  h: "х",
  i: "и",
  j: "ј",
  k: "к",
  l: "л",
  m: "м",
  n: "н",
  o: "о",
  p: "п",
  r: "р",
  s: "с",
  t: "т",
  u: "у",
  v: "в",
  x: "кс",
  z: "з",
  č: "ч",
  ć: "ќ",
  š: "ш",
  ž: "ж",
  đ: "ѓ",
};

/** Proper prefixes of the digraphs ("d", "dz", "l", "n", "s", ...). */
const DIGRAPH_PREFIXES: readonly string[] = Array.from(
  new Set(
    DIGRAPHS.flatMap(([latin]) =>
      Array.from({ length: latin.length - 1 }, (_, index) => latin.slice(0, index + 1)),
    ),
  ),
);

function isUpperCase(char: string): boolean {
  return char === char.toUpperCase() && char !== char.toLowerCase();
}

function applyCase(source: string, target: string): string {
  return isUpperCase(source) ? target.toUpperCase() : target;
}

/**
 * Convert Latin letters to Cyrillic. Cyrillic, digits and punctuation pass
 * through unchanged, so mixed input is safe.
 *
 * With `keepPendingDigraph` a trailing letter that may still become a digraph
 * ("l" in "lj", "dz" in "dzh") is left as typed, which makes live conversion
 * while typing feel natural. Turn it off (on blur / submit) for the final text.
 */
export function transliterate(
  text: string,
  options: { keepPendingDigraph?: boolean } = {},
): string {
  if (!text) return text;

  let body = text;
  let pending = "";

  if (options.keepPendingDigraph) {
    const lowerText = text.toLowerCase();
    let pendingPrefix = "";
    for (const prefix of DIGRAPH_PREFIXES) {
      if (lowerText.endsWith(prefix) && prefix.length > pendingPrefix.length) {
        pendingPrefix = prefix;
      }
    }
    if (pendingPrefix) {
      body = text.slice(0, text.length - pendingPrefix.length);
      pending = text.slice(text.length - pendingPrefix.length);
    }
  }

  const lowerBody = body.toLowerCase();
  let result = "";
  let index = 0;

  while (index < body.length) {
    const digraph = DIGRAPHS.find(([latin]) => lowerBody.startsWith(latin, index));
    if (digraph) {
      result += applyCase(body[index], digraph[1]);
      index += digraph[0].length;
      continue;
    }

    const single = SINGLE_LETTERS[lowerBody[index]];
    if (single) {
      result += applyCase(body[index], single);
      index += 1;
      continue;
    }

    result += body[index];
    index += 1;
  }

  return result + pending;
}
