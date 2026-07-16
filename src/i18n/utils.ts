import { LOCALES, DEFAULT_LOCALE } from "./config";
import type { Locale } from "./config";

/** A translatedField() object from Studio: one key per locale, `en` required. */
export type Translated<T = string> = Partial<Record<Locale, T>>;

/**
 * Picks a locale out of a translatedField object, falling back to English.
 *
 * This is the JS equivalent of the GROQ `coalesce(field[$lang], field.en)` the
 * queries used to do. It moved out of GROQ for two reasons:
 *
 *  1. Sanity TypeGen cannot type `field[$lang]` — it can't tell statically
 *     whether the brackets mean "look up a key" or "filter an array", so it
 *     widens every localized field to `string | Array<{en, cs, ...}>`.
 *  2. Fetching every locale in one query replaces six per-locale round trips
 *     (one per LOCALE) with a single one.
 */
export function pick<T>(
  field: Translated<T> | null | undefined,
  lang: Locale,
): T | null {
  return field?.[lang] ?? field?.[DEFAULT_LOCALE] ?? null;
}

/**
 * Like pick(), but for a value nested inside the locale object — mirroring
 * `coalesce(field[$lang].a.b, field.en.a.b)`.
 *
 * The difference matters and is easy to get wrong: pick() falls back when the
 * whole *locale entry* is missing, this falls back when the *leaf* is missing.
 * A Czech entry that exists but has an empty slug must still fall back to the
 * English slug — pick(...)?.slug would return null instead.
 */
export function pickDeep<T, R>(
  field: Translated<T> | null | undefined,
  lang: Locale,
  get: (v: T) => R | null | undefined,
): R | null {
  const localized = field?.[lang];
  const fromLang = localized == null ? null : (get(localized) ?? null);
  if (fromLang != null) return fromLang;
  const fallback = field?.[DEFAULT_LOCALE];
  return fallback == null ? null : (get(fallback) ?? null);
}

/** Returns the URL prefix for a locale. EN has no prefix. */
export function localePrefix(lang: Locale): string {
  return lang === DEFAULT_LOCALE ? "" : `/${lang}`;
}

/** Detects locale from a URL pathname. Falls back to DEFAULT_LOCALE. */
export function getLangFromUrl(url: URL): Locale {
  const segment = url.pathname.split("/")[1] as Locale;
  return LOCALES.includes(segment) ? segment : DEFAULT_LOCALE;
}

/**
 * Builds alternateUrls for hreflang + language switcher.
 * slugs: per-locale path segment from Sanity (e.g. "buyers", "kupujici").
 * Locales without a slug fall back to the EN slug, or to the locale homepage if no EN slug.
 */
export function buildAlternateUrls(
  origin: string,
  slugs: Partial<Record<Locale, string>> = {}
): Record<Locale, string> {
  const defaultSlug = slugs[DEFAULT_LOCALE];
  return Object.fromEntries(
    LOCALES.map((l) => {
      const slug = slugs[l] ?? defaultSlug;
      const home = l === DEFAULT_LOCALE ? `${origin}/` : `${origin}${localePrefix(l)}`;
      return [l, slug ? `${origin}${localePrefix(l)}/${slug}` : home];
    })
  ) as Record<Locale, string>;
}

/**
 * Builds alternateUrls for nested routes like /blog/post-slug/ or /listings/property-slug/.
 * indexSlugs: per-locale slug for the index page (e.g. "blog", "clanek").
 * itemSlugs: per-locale slug for the item (e.g. the post or property slug).
 */
export function buildNestedAlternateUrls(
  origin: string,
  indexSlugs: Partial<Record<Locale, string>>,
  itemSlugs: Partial<Record<Locale, string>>
): Record<Locale, string> {
  const defaultIndex = indexSlugs[DEFAULT_LOCALE];
  const defaultItem = itemSlugs[DEFAULT_LOCALE];
  return Object.fromEntries(
    LOCALES.map((l) => {
      const indexSlug = indexSlugs[l] ?? defaultIndex;
      const itemSlug = itemSlugs[l] ?? defaultItem;
      return [l, `${origin}${localePrefix(l)}/${indexSlug}/${itemSlug}`];
    })
  ) as Record<Locale, string>;
}
