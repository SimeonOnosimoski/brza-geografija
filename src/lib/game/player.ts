export const DEFAULT_NICKNAME = "Играч";
export const MAX_NICKNAME_LENGTH = 20;

const PROFILE_KEY = "brza-geografija:player:v1";
const SUBMITTED_KEY = "brza-geografija:submitted:v1";

type StoredProfile = { id: string; nickname: string };
type SubmittedMarker = { dateKey: string; playerId: string };

/** localStorage is optional: private mode and blocked storage fall back to memory. */
let memoryProfile: StoredProfile | null = null;

function readStorage<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore: the game keeps working without persistence.
  }
}

function createId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Trimmed, single-spaced, at most 20 characters; empty becomes the default player name. */
export function normalizeNickname(value: string): string {
  const cleaned = value
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NICKNAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : DEFAULT_NICKNAME;
}

function readProfile(): StoredProfile | null {
  const stored = readStorage<StoredProfile>(PROFILE_KEY) ?? memoryProfile;
  if (!stored || typeof stored.id !== "string" || stored.id.length < 8) return null;
  return { id: stored.id, nickname: typeof stored.nickname === "string" ? stored.nickname : "" };
}

/** Stable anonymous id for this browser, created on first use. */
export function getPlayerProfile(): { id: string; nickname: string } {
  if (typeof window === "undefined") return { id: "server", nickname: DEFAULT_NICKNAME };

  const existing = readProfile();
  if (existing) return { id: existing.id, nickname: normalizeNickname(existing.nickname) };

  const created: StoredProfile = { id: createId(), nickname: "" };
  memoryProfile = created;
  writeStorage(PROFILE_KEY, created);
  return { id: created.id, nickname: DEFAULT_NICKNAME };
}

/** Raw input as typed, so the intro field can stay empty and show a placeholder. */
export function loadNickname(): string {
  return readProfile()?.nickname ?? "";
}

export function saveNickname(value: string): void {
  const profile = getPlayerProfile();
  const next: StoredProfile = {
    id: profile.id,
    nickname: value.normalize("NFC").slice(0, MAX_NICKNAME_LENGTH),
  };
  memoryProfile = next;
  writeStorage(PROFILE_KEY, next);
}

/*
 * Nickname as an external store: the intro field reads it through
 * useSyncExternalStore, whose server snapshot is empty, so the persisted
 * value appears after hydration without a setState-in-effect.
 */
const nicknameListeners = new Set<() => void>();
let nicknameSnapshot: string | null = null;

export function subscribeNickname(listener: () => void): () => void {
  nicknameListeners.add(listener);
  return () => {
    nicknameListeners.delete(listener);
  };
}

export function getNicknameSnapshot(): string {
  if (nicknameSnapshot === null) nicknameSnapshot = loadNickname();
  return nicknameSnapshot;
}

export function getNicknameServerSnapshot(): string {
  return "";
}

/** Update the field and keep the stored nickname in sync. */
export function updateNickname(value: string): void {
  const next = value.normalize("NFC").slice(0, MAX_NICKNAME_LENGTH);
  nicknameSnapshot = next;
  saveNickname(next);
  for (const listener of nicknameListeners) listener();
}

export function hasSubmitted(dateKey: string, playerId: string): boolean {
  const marker = readStorage<SubmittedMarker>(SUBMITTED_KEY);
  return marker?.dateKey === dateKey && marker?.playerId === playerId;
}

export function markSubmitted(dateKey: string, playerId: string): void {
  writeStorage(SUBMITTED_KEY, { dateKey, playerId } satisfies SubmittedMarker);
}
