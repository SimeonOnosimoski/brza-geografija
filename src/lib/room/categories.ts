import type { CategoryId } from "@/lib/game/types";
import type { RoomCategory } from "./types";

/** The first player to press СТОП gives everyone this long to finish. */
export const STOP_SECONDS = 10;

/** How long the host may still swap the letter at the start of a round. */
export const REROLL_WINDOW_MS = 10_000;

export const MAX_CATEGORY_LENGTH = 30;
export const CATEGORY_SLOTS = 6;
export const ROUND_OPTIONS: readonly number[] = [3, 5, 7];

export type CategoryPreset = { name: string; classicId: CategoryId | null };

/** Locked for every room. */
export const FIXED_CATEGORIES: readonly RoomCategory[] = [
  { slot: 1, name: "Држава", classicId: "drzava" },
  { slot: 2, name: "Град", classicId: "grad" },
  { slot: 3, name: "Река", classicId: "reka" },
  { slot: 4, name: "Животно", classicId: "zivotno" },
];

export const CATEGORY_PRESETS: readonly CategoryPreset[] = [
  { name: "Планина", classicId: "planina" },
  { name: "Растение", classicId: "rastenie" },
  { name: "Позната личност", classicId: null },
  { name: "Филм / Серија", classicId: null },
  { name: "Храна / Пијалак", classicId: null },
  { name: "Спорт / Клуб", classicId: null },
  { name: "Предмет", classicId: null },
  { name: "Бренд", classicId: null },
];

export const DEFAULT_ROOM_CATEGORIES: readonly RoomCategory[] = [
  ...FIXED_CATEGORIES,
  { slot: 5, name: "Планина", classicId: "planina" },
  { slot: 6, name: "Растение", classicId: "rastenie" },
];

export function cleanCategoryName(value: string): string {
  return value
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CATEGORY_LENGTH)
    .trim();
}

export function presetForName(name: string): CategoryPreset | null {
  const clean = cleanCategoryName(name).toLowerCase();
  return CATEGORY_PRESETS.find((preset) => preset.name.toLowerCase() === clean) ?? null;
}

/** Keep the dictionary link when the typed name is one of our classic ones. */
export function buildCategory(slot: number, name: string): RoomCategory {
  const clean = cleanCategoryName(name) || "Категорија";
  return { slot, name: clean, classicId: presetForName(clean)?.classicId ?? null };
}

export function sameCategories(
  a: readonly RoomCategory[],
  b: readonly RoomCategory[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (category, index) =>
        category.slot === b[index].slot &&
        category.name === b[index].name &&
        category.classicId === b[index].classicId,
    )
  );
}

function clone(categories: readonly RoomCategory[]): RoomCategory[] {
  return categories.map((category) => ({ ...category }));
}

/** Rooms are public JSON, so anything malformed falls back to the defaults. */
export function sanitizeCategories(value: unknown): RoomCategory[] {
  const fallback = clone(DEFAULT_ROOM_CATEGORIES);
  if (!Array.isArray(value) || value.length !== CATEGORY_SLOTS) return fallback;

  return [
    ...clone(FIXED_CATEGORIES),
    ...[5, 6].map((slot) => {
      const stored = value.find(
        (entry) =>
          entry && typeof entry === "object" && Number((entry as { slot?: unknown }).slot) === slot,
      ) as { name?: unknown } | undefined;
      const name = typeof stored?.name === "string" ? stored.name : "";
      return buildCategory(slot, name || fallback[slot - 1].name);
    }),
  ];
}
