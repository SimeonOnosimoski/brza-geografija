import type { Language } from "@/lib/i18n";
import {
  FIRST_CHALLENGE_DATE,
  MAX_ELAPSED_SECONDS,
  TIME_ZONE,
  lettersFor,
} from "./constants";

const DAY_MS = 86_400_000;

const MONTHS: Record<Language, readonly string[]> = {
  mk: [
    "јануари", "февруари", "март", "април", "мај", "јуни",
    "јули", "август", "септември", "октомври", "ноември", "декември",
  ],
  en: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ],
};

const dateKeyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeOfDayFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function part(parts: Intl.DateTimeFormatPart[], type: string, fallback: string): string {
  return parts.find((value) => value.type === type)?.value ?? fallback;
}

/** YYYY-MM-DD of "now" as seen in Europe/Skopje. */
export function getSkopjeDateKey(now: Date = new Date()): string {
  const parts = dateKeyFormatter.formatToParts(now);
  return `${part(parts, "year", "1970")}-${part(parts, "month", "01")}-${part(parts, "day", "01")}`;
}

function dateKeyToUtcMs(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Move a YYYY-MM-DD key by whole days (calendar arithmetic, no time zones). */
export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS);
  const pad = (value: number) => value.toString().padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Day #1 is FIRST_CHALLENGE_DATE in Skopje. */
export function getDayNumber(dateKey: string = getSkopjeDateKey()): number {
  const diff = dateKeyToUtcMs(dateKey) - dateKeyToUtcMs(FIRST_CHALLENGE_DATE);
  return Math.max(1, Math.floor(diff / DAY_MS) + 1);
}

/** Stable FNV-1a hash, so the same date always yields the same letter. */
function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** The one fixed letter of the day for the chosen language's pool. */
export function getDailyLetter(dateKey: string, language: Language = "mk"): string {
  const pool = lettersFor(language);
  const seed = language === "en" ? `fast-geography:${dateKey}` : `brza-geografija:${dateKey}`;
  return pool[hashSeed(seed) % pool.length];
}

/** Milliseconds left until the next challenge (00:00 in Skopje). */
export function getMsUntilNextChallenge(now: Date = new Date()): number {
  const parts = timeOfDayFormatter.formatToParts(now);
  const hours = Number(part(parts, "hour", "0"));
  const minutes = Number(part(parts, "minute", "0"));
  const seconds = Number(part(parts, "second", "0"));
  const elapsed = ((hours * 60 + minutes) * 60 + seconds) * 1000 + now.getMilliseconds();
  return Math.max(0, DAY_MS - elapsed);
}

/** "24 ноември 2026" (mk) or "24 November 2026" (en). */
export function formatDayLabel(dateKey: string, language: Language = "mk"): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return `${day} ${MONTHS[language][month - 1] ?? ""} ${year}`.trim();
}

/**
 * "03:41" — stopwatch style, counting up. Capped at 999 s, the same ceiling as
 * the stored time, so the score card and the leaderboard always agree.
 */
export function formatStopwatch(ms: number): string {
  const totalSeconds = Math.min(MAX_ELAPSED_SECONDS, Math.max(0, Math.round(ms / 1000)));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

/** "07:31:02" — countdown to the next challenge. */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => value.toString().padStart(2, "0"))
    .join(":");
}
