"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_LANGUAGE,
  type Language,
  type Translate,
  localizeCategoryName,
  translate,
} from "@/lib/i18n";

const LANGUAGE_KEY = "brza-geografija:language:v1";

/*
 * The chosen language as an external store. The server snapshot is always the
 * default, so the first paint is Macedonian and a stored "en" applies right
 * after hydration without a setState-in-effect.
 */
const listeners = new Set<() => void>();
let languageSnapshot: Language | null = null;

function loadLanguage(): Language {
  if (typeof window === "undefined") return DEFAULT_LANGUAGE;
  try {
    return window.localStorage.getItem(LANGUAGE_KEY) === "en" ? "en" : "mk";
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLanguageSnapshot(): Language {
  if (languageSnapshot === null) languageSnapshot = loadLanguage();
  return languageSnapshot;
}

export function getLanguageServerSnapshot(): Language {
  return DEFAULT_LANGUAGE;
}

/** Switch the language and store it for the next visit. */
export function setLanguage(next: Language): void {
  languageSnapshot = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // Ignore: the switch still works for this page view.
    }
  }
  for (const listener of listeners) listener();
}

/** Current language plus a translator and a category-name helper. */
export function useLanguage(): {
  language: Language;
  setLanguage: (next: Language) => void;
  t: Translate;
  categoryName: (name: string) => string;
} {
  const language = useSyncExternalStore(
    subscribeLanguage,
    getLanguageSnapshot,
    getLanguageServerSnapshot,
  );

  const t = useCallback<Translate>((key, vars) => translate(language, key, vars), [language]);
  const categoryName = useCallback(
    (name: string) => localizeCategoryName(name, language),
    [language],
  );

  return { language, setLanguage, t, categoryName };
}
