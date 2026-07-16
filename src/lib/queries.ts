import { defineQuery } from "groq";
import type { SanityImageSource } from "@sanity/image-url";
import { sanityClient } from "./sanity";
import { urlFor } from "./image";
import type { Locale } from "@i18n/config";
import { LOCALES } from "@i18n/config";
import { pick, pickDeep } from "@i18n/utils";
import type { Translated } from "@i18n/utils";
import type {
  ALL_PROPERTIES_QUERY_RESULT,
  HOMEPAGE_SEO_QUERY_RESULT,
  NAVIGATION_QUERY_RESULT,
} from "./sanity.types";
import type {
  Activity,
  ContactInfo,
  HomePageData,
  LegalPageData,
  NavItem,
  PageContent,
  Post,
  Property,
  Review,
  ServiceCard,
  ServicePageData,
  UnifiedPath,
} from "./types";

// ── Build-time promise cache ───────────────────────────────────────────────────
// Deduplicates identical Sanity fetches within a single build (e.g. getAllPaths
// called from multiple getStaticPaths, getContactInfo called from index + ResortSection).

const _cache = new Map<string, Promise<unknown>>();
function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!_cache.has(key)) _cache.set(key, fn());
  return _cache.get(key) as Promise<T>;
}

// ── GROQ helpers ──────────────────────────────────────────────────────────────

type SlugLike = { current?: string | null } | null;

/** Flattens a translatedField of slugs — `{ en: { current }, cs: { current } }` —
 *  into the `{ en: "buyers", cs: "kupujici" }` shape the routing helpers expect.
 *  Used by service, blogPost, property, blogTag. Empty locales are omitted. */
function slugMap(
  slugs: Translated<SlugLike> | null | undefined,
): Partial<Record<Locale, string>> {
  const out: Partial<Record<Locale, string>> = {};
  for (const l of LOCALES) {
    const current = slugs?.[l]?.current;
    if (current) out[l] = current;
  }
  return out;
}

/** Same, for seoSettings — its slugs sit one level deeper, under
 *  `translations.{lang}.slug`, alongside metaTitle/metaDescription. */
function translationSlugMap(
  translations: Translated<{ slug?: SlugLike } | null> | null | undefined,
): Partial<Record<Locale, string>> {
  const out: Partial<Record<Locale, string>> = {};
  for (const l of LOCALES) {
    const current = translations?.[l]?.slug?.current;
    if (current) out[l] = current;
  }
  return out;
}

/** Builds an og:image URL (1200×630, jpg) from a raw Sanity image object.
 *  Takes the object rather than a URL so the editor's hotspot decides what
 *  survives the crop — a bare `asset->url` carries no hotspot. */
export function sanityOgImage(
  image: SanityImageSource | null | undefined,
): string | undefined {
  if (!image) return undefined;
  return urlFor(image)
    .width(1200)
    .height(630)
    .fit("crop")
    .format("jpg")
    .quality(85)
    .url();
}

// ── Routing ───────────────────────────────────────────────────────────────────

export const ALL_PATHS_QUERY = defineQuery(`{
    "pages": *[_type == "seoSettings" && isHomepage != true]{
      "enSlug": translations.en.slug.current,
      translations
    },
    "services": *[_type == "service" && defined(slug.en.current)]{
      "enSlug": slug.en.current,
      slug
    },
    "properties": *[_type == "property" && defined(slug.en.current)]{
      "enSlug": slug.en.current,
      slug
    },
    "posts": *[_type == "blogPost" && defined(slug.en.current)]{
      "enSlug": slug.en.current,
      slug
    }
  }`);

/** Returns every routable document across all types, normalised to UnifiedPath.
 *  Add new types here as the project grows — page files filter by `type`. */
export function getAllPaths(): Promise<UnifiedPath[]> {
  return cached("getAllPaths", async () => {
    const result = await sanityClient.fetch(ALL_PATHS_QUERY);

    return [
      ...result.pages
        .filter((p) => !!p.enSlug)
        .map((p) => ({
          type: "page" as const,
          enSlug: p.enSlug!,
          slugs: translationSlugMap(p.translations),
        })),
      ...result.services
        .filter((s) => !!s.enSlug)
        .map((s) => ({
          type: "service" as const,
          enSlug: s.enSlug!,
          slugs: slugMap(s.slug),
        })),
      ...result.properties
        .filter((p) => !!p.enSlug)
        .map((p) => ({
          type: "property" as const,
          enSlug: p.enSlug!,
          slugs: slugMap(p.slug),
        })),
      ...result.posts
        .filter((p) => !!p.enSlug)
        .map((p) => ({
          type: "post" as const,
          enSlug: p.enSlug!,
          slugs: slugMap(p.slug),
        })),
    ];
  });
}

// ── Page content ──────────────────────────────────────────────────────────────

export const HOMEPAGE_SEO_QUERY =
  defineQuery(`*[_type == "seoSettings" && isHomepage == true][0]{ title, translations, ogImage }`);

/** Homepage SEO — identified by isHomepage flag, not a slug. */
export async function getHomepageSeo(lang: Locale): Promise<PageContent | null> {
  const d = await cached("getHomepageSeo", () =>
    sanityClient.fetch(HOMEPAGE_SEO_QUERY),
  );
  return d && toPageContent(d, lang);
}

export const PAGE_CONTENT_QUERY =
  defineQuery(`*[_type == "seoSettings" && translations.en.slug.current == $enSlug][0]{ title, translations, ogImage }`);

export async function getPageContent(
  lang: Locale,
  enSlug: string,
): Promise<PageContent | null> {
  const d = await sanityClient.fetch(PAGE_CONTENT_QUERY, { enSlug });
  return d && toPageContent(d, lang);
}

/** Shared by the two seoSettings lookups above — same projection, same shape. */
function toPageContent(
  d: HOMEPAGE_SEO_QUERY_RESULT & object,
  lang: Locale,
): PageContent {
  const t = pick(d.translations, lang);
  return {
    title: d.title,
    metaTitle: t?.metaTitle ?? null,
    metaDescription: t?.metaDescription ?? null,
    ogImage: d.ogImage ?? null,
  };
}

export const SERVICE_PAGE_QUERY =
  defineQuery(`*[_type == "service" && slug.en.current == $enSlug][0]{
      pageTitle,
      pageHeading,
      pageSubtitle,
      description,
      "featureLists":    featureLists[]{
        title,
        "items": items[]{ emoji, title, description }
      },
      ctaText,
      cardButtonText,
      agentQuote,
      "ctaHref": *[_type == "seoSettings" && translations.en.slug.current == "sell-property"][0].translations,
      metaTitle,
      metaDescription,
      slug,
      "imageDesktop":    imageDesktop.asset->{ "url": url, "width": metadata.dimensions.width, "height": metadata.dimensions.height },
      "imageMobile":     imageMobile.asset->{ "url": url, "width": metadata.dimensions.width, "height": metadata.dimensions.height },
      formMessagePlaceholder,
      formSubmitText
    }`);

export async function getServicePageData(
  lang: Locale,
  enSlug: string,
): Promise<ServicePageData | null> {
  const d = await sanityClient.fetch(SERVICE_PAGE_QUERY, { enSlug });
  if (!d) return null;
  return {
    title: pick(d.pageTitle, lang)!,
    enTitle: d.pageTitle?.en ?? null,
    pageHeading: pick(d.pageHeading, lang)!,
    pageSubtitle: pick(d.pageSubtitle, lang),
    description: pick(d.description, lang),
    featureLists: (d.featureLists ?? []).map((fl) => ({
      title: pick(fl.title, lang)!,
      items: (fl.items ?? []).map((it) => ({
        emoji: it.emoji ?? null,
        title: pick(it.title, lang)!,
        description: pick(it.description, lang)!,
      })),
    })),
    ctaText: pick(d.ctaText, lang),
    cardButtonText: pick(d.cardButtonText, lang),
    agentQuote: pick(d.agentQuote, lang),
    ctaHref: pickDeep(d.ctaHref, lang, (t) => t?.slug?.current),
    metaTitle: pick(d.metaTitle, lang),
    metaDescription: pick(d.metaDescription, lang),
    slugs: slugMap(d.slug),
    imageDesktop: d.imageDesktop,
    imageMobile: d.imageMobile,
    // These two never had an English fallback — a missing translation stays empty.
    formMessagePlaceholder: d.formMessagePlaceholder?.[lang] ?? null,
    formSubmitText: d.formSubmitText?.[lang] ?? null,
  };
}

// ── Home sections ─────────────────────────────────────────────────────────────

export const HOME_PAGE_QUERY = defineQuery(`*[_type == "homePage"][0]{
        heroTitle, heroSubtitle,
        heroBtn1, "heroBtn1Href": heroBtn1Page->translations,
        heroBtn2, "heroBtn2Href": heroBtn2Page->translations,
        resortTitle, resortSubtitle, resortDescription, resortImageAlt,
        listingsTitle, listingsSubtitle, listingsViewAll,
        servicesTitle, servicesSubtitle,
        activitiesTitle, activitiesSubtitle,
        reviewsTitle, reviewsSubtitle,
        contactTitle, contactSubtitle,
        blogTitle, blogSubtitle, blogViewAll
      }`);

/** Fetches all home page copy from the singleton homePage document. */
export async function getHomePage(lang: Locale): Promise<HomePageData | null> {
  const d = await cached("getHomePage", () =>
    sanityClient.fetch(HOME_PAGE_QUERY),
  );
  if (!d) return null;
  return {
    heroTitle: pick(d.heroTitle, lang),
    heroSubtitle: pick(d.heroSubtitle, lang),
    heroBtn1: pick(d.heroBtn1, lang),
    heroBtn1Href: pickDeep(d.heroBtn1Href, lang, (t) => t?.slug?.current),
    heroBtn2: pick(d.heroBtn2, lang),
    heroBtn2Href: pickDeep(d.heroBtn2Href, lang, (t) => t?.slug?.current),
    resortTitle: pick(d.resortTitle, lang),
    resortSubtitle: pick(d.resortSubtitle, lang),
    resortDescription: pick(d.resortDescription, lang),
    resortImageAlt: pick(d.resortImageAlt, lang),
    listingsTitle: pick(d.listingsTitle, lang),
    listingsSubtitle: pick(d.listingsSubtitle, lang),
    listingsViewAll: pick(d.listingsViewAll, lang),
    servicesTitle: pick(d.servicesTitle, lang),
    servicesSubtitle: pick(d.servicesSubtitle, lang),
    activitiesTitle: pick(d.activitiesTitle, lang),
    activitiesSubtitle: pick(d.activitiesSubtitle, lang),
    reviewsTitle: pick(d.reviewsTitle, lang),
    reviewsSubtitle: pick(d.reviewsSubtitle, lang),
    contactTitle: pick(d.contactTitle, lang),
    contactSubtitle: pick(d.contactSubtitle, lang),
    blogTitle: pick(d.blogTitle, lang),
    blogSubtitle: pick(d.blogSubtitle, lang),
    blogViewAll: pick(d.blogViewAll, lang),
  };
}

export const CONTACT_PAGE_SLUG_QUERY = defineQuery(
  `*[_type == "seoSettings" && translations.en.slug.current == "contact"][0]{ translations }`,
);

/** Resolves the lang-specific slug for the "contact" seoSettings page. */
export async function getContactPageSlug(lang: Locale): Promise<string | null> {
  const d = await cached("getContactPageSlug", () =>
    sanityClient.fetch(CONTACT_PAGE_SLUG_QUERY),
  );
  return pickDeep(d?.translations, lang, (t) => t?.slug?.current);
}

export const PRIVACY_POLICY_QUERY = defineQuery(
  `*[_type == "seoSettings" && translations.en.slug.current == "privacy-policy"][0]{ title, translations }`,
);

export async function getPrivacyPolicyPage(lang: Locale) {
  const d = await cached("getPrivacyPolicyPage", () =>
    sanityClient.fetch(PRIVACY_POLICY_QUERY),
  );
  if (!d) return null;
  return {
    slug: pickDeep(d.translations, lang, (t) => t?.slug?.current),
    // Note the asymmetry, preserved from the original coalesce(): the slug falls
    // back to English, but the title falls back to the document's internal name
    // rather than to the English metaTitle.
    title: d.translations?.[lang]?.metaTitle ?? d.title ?? null,
  };
}

export const CONTACT_INFO_QUERY = defineQuery(
  `*[_type == "contactInfo"][0]{ locationName, address, phone, email, advisorName, advisorTitle }`,
);

export async function getContactInfo(lang: Locale): Promise<ContactInfo | null> {
  const d = await cached("getContactInfo", () =>
    sanityClient.fetch(CONTACT_INFO_QUERY),
  );
  if (!d) return null;
  return {
    locationName: pick(d.locationName, lang),
    address: d.address,
    phone: d.phone,
    email: d.email,
    advisorName: d.advisorName,
    advisorTitle: pick(d.advisorTitle, lang),
  };
}

export const REVIEW_COUNT_QUERY = defineQuery(`count(*[_type == "review"])`);

export function getReviewCount() {
  return cached("getReviewCount", () => sanityClient.fetch(REVIEW_COUNT_QUERY));
}

export const REVIEWS_QUERY = defineQuery(`*[_type == "review"] | order(order asc) {
      name, location, text,
      "photoUrl": photo.asset->url + "?w=192"
    }`);

export async function getReviews(lang: Locale): Promise<Review[]> {
  const rows = await cached("getReviews", () =>
    sanityClient.fetch(REVIEWS_QUERY),
  );
  return rows.map((r) => ({
    name: pick(r.name, lang)!,
    location: pick(r.location, lang)!,
    text: pick(r.text, lang)!,
    photoUrl: r.photoUrl ?? null,
  }));
}

export const ACTIVITIES_QUERY = defineQuery(`*[_type == "activity"] | order(order asc) {
      name, buttonText, url,
      "imageUrl":   image.asset->url,
      "alt":        image.alt
    }`);

export async function getActivities(lang: Locale): Promise<Activity[]> {
  const rows = await cached("getActivities", () =>
    sanityClient.fetch(ACTIVITIES_QUERY),
  );
  return rows.map((a) => ({
    name: pick(a.name, lang)!,
    buttonText: pick(a.buttonText, lang)!,
    url: a.url,
    imageUrl: a.imageUrl ?? null,
    alt: pick(a.alt, lang),
  }));
}

export const LEGAL_PAGE_QUERY = defineQuery(
  `*[_type == "legalPage" && key == $key][0]{ heading, body }`,
);

export async function getLegalPageData(
  lang: Locale,
  key: string,
): Promise<LegalPageData | null> {
  const d = await sanityClient.fetch(LEGAL_PAGE_QUERY, { key });
  if (!d) return null;
  return { heading: pick(d.heading, lang), body: pick(d.body, lang) };
}

export const LISTINGS_SLUGS_QUERY = defineQuery(
  `*[_type == "seoSettings" && translations.en.slug.current == "listings"][0]{ translations }`,
);

/** Per-language slugs for the listings index page (from seoSettings). */
export async function getListingsSlugs(): Promise<
  Partial<Record<Locale, string>>
> {
  const d = await cached("getListingsSlugs", () =>
    sanityClient.fetch(LISTINGS_SLUGS_QUERY),
  );
  return translationSlugMap(d?.translations);
}

// ── Properties — batched dataset ────────────────────────────────────────────
// One cached fetch per locale (the superset: includes hidden properties, since
// getPropertyDetail must still resolve a direct URL to a hidden listing).
// getPropertyDetail/getProperties become pure JS selectors over it — see
// build-speed-playbook.md §3 for the pattern this follows.

type RawProperty = ALL_PROPERTIES_QUERY_RESULT[number];

const PROPERTY_RAW_PROJECTION = /* groq */ `{
  "enSlug":          slug.en.current,
  title,
  price,
  bedrooms,
  bathrooms,
  area,
  slug,
  featured,
  "status":          status->{ name, key },
  "labels":          labels[]->{ name, key },
  "propertyType":    propertyType->{ name },
  "gallery":         gallery[]{ "url": asset->url, alt },
  "ogImage":         gallery[0],
  description,
  year,
  "features":        features[]->{ name },
  metaTitle,
  metaDescription,
  videoUrl,
  virtualTourUrl,
  hidden,
  pinnedToTop,
  pinOrder,
  _createdAt
}`;

/** Mirrors the `select()` ranking in the old getProperties order() clause — same cases, same order. */
function propertyRank(p: RawProperty): number {
  const labelKeys = (p.labels ?? []).map((l) => l.key?.current).filter(Boolean);
  const statusKey = p.status?.key?.current;
  if (labelKeys.includes("off-market")) return 9;
  if (statusKey === "sale" && !labelKeys.includes("sold") && !labelKeys.includes("reserved")) return 1;
  if (statusKey === "sale" && labelKeys.includes("reserved")) return 2;
  if (statusKey === "rent" && !labelKeys.includes("rented") && !labelKeys.includes("reserved")) return 3;
  if (statusKey === "rent" && labelKeys.includes("reserved")) return 4;
  if (statusKey === "sale" && labelKeys.includes("sold")) return 5;
  if (statusKey === "rent" && labelKeys.includes("rented")) return 6;
  return 9;
}

function comparePropertyOrder(a: RawProperty, b: RawProperty): number {
  const rankDiff = propertyRank(a) - propertyRank(b);
  if (rankDiff !== 0) return rankDiff;
  const pinDiff = (b.pinnedToTop ? 1 : 0) - (a.pinnedToTop ? 1 : 0);
  if (pinDiff !== 0) return pinDiff;
  const pinOrderDiff = (a.pinOrder ?? 9999) - (b.pinOrder ?? 9999);
  if (pinOrderDiff !== 0) return pinOrderDiff;
  return new Date(b._createdAt).getTime() - new Date(a._createdAt).getTime();
}

/** Sized Sanity CDN image URL — mirrors the `asset->url + "?w=N"` pattern used throughout. */
function sizedImage(url: string | null, width: number): string | null {
  return url ? `${url}?w=${width}` : null;
}

export const ALL_PROPERTIES_QUERY = defineQuery(
  `*[_type == "property"] ${PROPERTY_RAW_PROJECTION}`,
);

// No `lang` in the key: the raw set now carries every locale, so one fetch
// serves all six (it used to be one fetch per locale).
function getAllPropertiesRaw(): Promise<RawProperty[]> {
  return cached("getAllPropertiesRaw", async () => {
    const raw = await sanityClient.fetch(ALL_PROPERTIES_QUERY);
    return [...raw].sort(comparePropertyOrder);
  });
}

/** Fields shared by the card and detail views. */
function propertyCommon(p: RawProperty, lang: Locale) {
  return {
    title: pick(p.title, lang)!,
    price: p.price ?? null,
    bedrooms: p.bedrooms ?? null,
    bathrooms: p.bathrooms ?? null,
    area: p.area ?? null,
    slug: pickDeep(p.slug, lang, (s) => s?.current) ?? p.enSlug!,
    featured: p.featured ?? false,
    status: p.status && {
      name: pick(p.status.name, lang)!,
      key: p.status.key as { current: string },
    },
    labels: (p.labels ?? []).map((l) => ({
      name: pick(l.name, lang)!,
      key: l.key as { current: string },
    })),
    propertyType: p.propertyType && { name: pick(p.propertyType.name, lang)! },
    ogImage: p.ogImage ?? null,
  };
}

export async function getPropertyDetail(
  lang: Locale,
  enSlug: string,
): Promise<Property | null> {
  const all = await getAllPropertiesRaw();
  const p = all.find((x) => x.enSlug === enSlug);
  if (!p) return null;
  return {
    ...propertyCommon(p, lang),
    enTitle: p.title?.en ?? null,
    images: (p.gallery ?? []).map((g) => g.url!),
    galleryImages: (p.gallery ?? []).map((g) => ({
      url: g.url!,
      alt: pick(g.alt, lang),
    })),
    description: pick(p.description, lang),
    year: p.year ?? null,
    features: (p.features ?? []).map((f) => ({ name: pick(f.name, lang)! })),
    metaTitle: pick(p.metaTitle, lang),
    metaDescription: pick(p.metaDescription, lang),
    videoUrl: p.videoUrl ?? null,
    virtualTourUrl: p.virtualTourUrl ?? null,
  };
}

export async function getProperties(
  lang: Locale,
  limit?: number,
  excludeEnSlug?: string,
): Promise<Property[]> {
  const all = await getAllPropertiesRaw();
  let items = all.filter((p) => !p.hidden);
  if (excludeEnSlug) items = items.filter((p) => p.enSlug !== excludeEnSlug);
  if (limit != null) items = items.slice(0, limit);
  return items.map((p) => ({
    ...propertyCommon(p, lang),
    images: (p.gallery ?? []).map((g) => sizedImage(g.url, 960)!),
  }));
}

/** All blog tags with per-locale slugs + names/SEO — used by tag page getStaticPaths. */
export const TAG_PATHS_QUERY =
  defineQuery(`*[_type == "blogTag" && defined(slug.en.current)] | order(name.en asc) {
        _id,
        slug,
        "names": name,
        "metaTitles": metaTitle,
        "metaDescriptions": metaDescription
      }`);

export async function getTagPaths(): Promise<
  {
    _id: string;
    slugs: Partial<Record<Locale, string>>;
    names: Partial<Record<Locale, string>>;
    metaTitles: Partial<Record<Locale, string>>;
    metaDescriptions: Partial<Record<Locale, string>>;
  }[]
> {
  const rows = await cached("getTagPaths", () =>
    sanityClient.fetch(TAG_PATHS_QUERY),
  );
  return rows.map((t) => ({
    _id: t._id,
    slugs: slugMap(t.slug),
    names: t.names ?? {},
    metaTitles: t.metaTitles ?? {},
    metaDescriptions: t.metaDescriptions ?? {},
  }));
}

export const BLOG_SLUGS_QUERY = defineQuery(
  `*[_type == "seoSettings" && translations.en.slug.current == "blog"][0]{ translations }`,
);

/** Per-language slugs for the blog index page (from seoSettings). */
export async function getBlogSlugs(): Promise<Partial<Record<Locale, string>>> {
  const d = await cached("getBlogSlugs", () =>
    sanityClient.fetch(BLOG_SLUGS_QUERY),
  );
  return translationSlugMap(d?.translations);
}

// ── Blog posts — batched dataset ────────────────────────────────────────────
// One cached fetch per locale, using the richest (detail) projection; listings
// derive their lighter card view from the same in-memory set. See §3 of
// build-speed-playbook.md for the pattern.

type RawPost = {
  enSlug: string;
  title: string;
  enTitle: string | null;
  description: string | null;
  mainImageUrl: string | null;
  mainImageAlt: string | null;
  ogImage: SanityImageSource | null;
  publishedAt: string;
  tag: { name: string } | null;
  tagRef: string | null;
  tagSlug: string | null;
  featured: boolean;
  slug: string;
  body: Post["body"] | null;
  faq: Post["faq"] | null;
  ctaTitle: string | null;
  ctaText: Post["ctaText"] | null;
  ctaButton: Post["ctaButton"];
  metaTitle: string | null;
  metaDescription: string | null;
};

const POST_RAW_PROJECTION = `{
  "enSlug":          slug.en.current,
  "title":           coalesce(title[$lang], title.en),
  "enTitle":         title.en,
  "description":     coalesce(description[$lang], description.en),
  "mainImageUrl":    mainImage.asset->url,
  "mainImageAlt":    coalesce(mainImage.alt[$lang], mainImage.alt.en),
  "ogImage":         mainImage,
  publishedAt,
  "tag":             tag->{ "name": coalesce(name[$lang], name.en) },
  "tagRef":          tag._ref,
  "tagSlug":         tag->slug[$lang].current,
  featured,
  "slug":            coalesce(slug[$lang].current, slug.en.current),
  "body":            coalesce(body[$lang], body.en)[]{
    ...,
    _type == "image"    => { ..., "asset": asset->{ url } },
    _type == "photoRow" => { "left": left{ "asset": asset->{ url }, alt }, "right": right{ "asset": asset->{ url }, alt } },
    markDefs[]{
      ...,
      "internalRef": internalLink->{
        _type,
        "isHomepage": select(_type == "seoSettings" => isHomepage, false),
        "slug": select(
          _type == "seoSettings" => select(
            isHomepage == true => null,
            coalesce(translations[$lang].slug.current, translations.en.slug.current)
          ),
          coalesce(slug[$lang].current, slug.en.current)
        )
      }
    }
  },
  "faq":             faq[]{
    "question": coalesce(question[$lang], question.en),
    "answer":   coalesce(answer[$lang], answer.en)
  },
  "ctaTitle":        coalesce(ctaTitle[$lang], ctaTitle.en),
  "ctaText":         coalesce(ctaText[$lang], ctaText.en)[]{
    _key, _type, style,
    children[]{ _key, _type, text, marks },
    markDefs[]{
      _key, _type, href, blank,
      "internalRef": internalLink->{
        _type,
        "isHomepage": select(_type == "seoSettings" => isHomepage, false),
        "slug": select(
          _type == "seoSettings" => select(
            isHomepage == true => null,
            coalesce(translations[$lang].slug.current, translations.en.slug.current)
          ),
          coalesce(slug[$lang].current, slug.en.current)
        )
      }
    }
  },
  "ctaButton":       ctaButton->{
    "label": coalesce(label[$lang], label.en),
    "page":  page->{
      _type,
      "isHomepage": select(_type == "seoSettings" => isHomepage, false),
      "slug": select(
        _type == "seoSettings" => select(
          isHomepage == true => null,
          coalesce(translations[$lang].slug.current, translations.en.slug.current)
        ),
        coalesce(slug[$lang].current, slug.en.current)
      )
    }
  },
  "metaTitle":       coalesce(metaTitle[$lang], metaTitle.en),
  "metaDescription": coalesce(metaDescription[$lang], metaDescription.en)
}`;

// The odd one out: this query keeps `[$lang]` and stays hand-typed, so it also
// stays one fetch per locale. Everything else now fetches every locale at once
// and picks in JS — but `body`/`ctaText` are Portable Text, and their projection
// reaches *inside* the localized field to dereference image assets and resolve
// internal links. Dropping `$lang` there would mean spelling the body projection
// out once per locale and resolving link slugs in JS by walking the block tree.
// Not worth it: `Post["body"]` is `unknown[]`, and PostBody.astro declares its
// own block types anyway, so TypeGen has nothing to contribute here today.
// @sanity-typegen-ignore
export const ALL_POSTS_QUERY = defineQuery(
  `*[_type == "blogPost"] | order(coalesce(featured, false) desc, publishedAt desc) ${POST_RAW_PROJECTION}`,
);

function getAllPostsRaw(lang: Locale): Promise<RawPost[]> {
  return cached(`getAllPostsRaw:${lang}`, () =>
    sanityClient.fetch<RawPost[]>(ALL_POSTS_QUERY, { lang }),
  );
}

export async function getPostDetail(
  lang: Locale,
  enSlug: string,
): Promise<Post | null> {
  const posts = await getAllPostsRaw(lang);
  const p = posts.find((x) => x.enSlug === enSlug);
  if (!p) return null;
  return {
    title: p.title,
    enTitle: p.enTitle,
    description: p.description,
    mainImage: sizedImage(p.mainImageUrl, 1880),
    mainImageAlt: p.mainImageAlt,
    ogImage: p.ogImage,
    publishedAt: p.publishedAt,
    tag: p.tag,
    tagRef: p.tagRef,
    tagSlug: p.tagSlug,
    slug: p.slug,
    body: p.body,
    faq: p.faq,
    ctaTitle: p.ctaTitle,
    ctaText: p.ctaText,
    ctaButton: p.ctaButton,
    metaTitle: p.metaTitle,
    metaDescription: p.metaDescription,
  };
}

/** Mirrors the old order(select(tag._ref == $tagRef => 1, 0) desc, featured desc, publishedAt desc):
 *  stable JS sort by tag-match only, over an array already pre-sorted by (featured, publishedAt). */
export async function getPosts(
  lang: Locale,
  limit?: number,
  excludeEnSlug?: string,
  tagRef?: string,
): Promise<Post[]> {
  const all = await getAllPostsRaw(lang);
  let items = excludeEnSlug ? all.filter((p) => p.enSlug !== excludeEnSlug) : all;
  if (tagRef) {
    items = [...items].sort(
      (a, b) => (b.tagRef === tagRef ? 1 : 0) - (a.tagRef === tagRef ? 1 : 0),
    );
  }
  if (limit != null) items = items.slice(0, limit);
  return items.map((p) => ({
    title: p.title,
    description: p.description,
    mainImage: sizedImage(p.mainImageUrl, 960),
    mainImageAlt: p.mainImageAlt,
    ogImage: p.ogImage,
    publishedAt: p.publishedAt,
    tag: p.tag,
    featured: p.featured,
    slug: p.slug,
  }));
}

export const LISTINGS_TEXTS_QUERY = defineQuery(`*[_type == "listingsTexts"][0]{
        pageTitle, pageSubtitle, priceOnRequest, photos, bedroom, bath,
        areaSize, propertyType, price, propertyStatus, yearBuilt, features,
        description, details, video, virtualTour, readMore, readLess,
        allPhotos, otherProperties
      }`);

export async function getListingsTexts(lang: Locale) {
  const d = await cached("getListingsTexts", () =>
    sanityClient.fetch(LISTINGS_TEXTS_QUERY),
  );
  if (!d) return null;
  return {
    pageTitle: pick(d.pageTitle, lang),
    pageSubtitle: pick(d.pageSubtitle, lang),
    priceOnRequest: pick(d.priceOnRequest, lang),
    photos: pick(d.photos, lang),
    bedroom: pick(d.bedroom, lang),
    bath: pick(d.bath, lang),
    areaSize: pick(d.areaSize, lang),
    propertyType: pick(d.propertyType, lang),
    price: pick(d.price, lang),
    propertyStatus: pick(d.propertyStatus, lang),
    yearBuilt: pick(d.yearBuilt, lang),
    features: pick(d.features, lang),
    description: pick(d.description, lang),
    details: pick(d.details, lang),
    video: pick(d.video, lang),
    virtualTour: pick(d.virtualTour, lang),
    readMore: pick(d.readMore, lang),
    readLess: pick(d.readLess, lang),
    allPhotos: pick(d.allPhotos, lang),
    otherProperties: pick(d.otherProperties, lang),
  };
}

export const CONTACT_TEXTS_QUERY = defineQuery(
  `*[_type == "contactTexts"][0]{ title, subtitle }`,
);

export async function getContactTexts(lang: Locale) {
  const d = await cached("getContactTexts", () =>
    sanityClient.fetch(CONTACT_TEXTS_QUERY),
  );
  if (!d) return null;
  return { title: pick(d.title, lang), subtitle: pick(d.subtitle, lang) };
}

export const SELLERS_TEXTS_QUERY = defineQuery(
  `*[_type == "sellersTexts"][0]{ title, subtitle }`,
);

export async function getSellersTexts(lang: Locale) {
  const d = await cached("getSellersTexts", () =>
    sanityClient.fetch(SELLERS_TEXTS_QUERY),
  );
  if (!d) return null;
  return {
    title: pick(d.title, lang),
    enTitle: d.title?.en ?? null,
    subtitle: pick(d.subtitle, lang),
  };
}

export const BLOG_TEXTS_QUERY = defineQuery(
  `*[_type == "blogTexts"][0]{ pageTitle, pageSubtitle, relatedPosts, ctaReplyNote }`,
);

export async function getBlogTexts(lang: Locale) {
  const d = await cached("getBlogTexts", () =>
    sanityClient.fetch(BLOG_TEXTS_QUERY),
  );
  if (!d) return null;
  return {
    pageTitle: pick(d.pageTitle, lang),
    pageSubtitle: pick(d.pageSubtitle, lang),
    relatedPosts: pick(d.relatedPosts, lang),
    ctaReplyNote: pick(d.ctaReplyNote, lang),
  };
}

export const SERVICES_QUERY = defineQuery(`*[_type == "service"] | order(order asc) {
      name, cardDescription, cardButtonText, slug,
      "cardIconUrl":     cardIcon.asset->url
    }`);

export async function getServices(lang: Locale): Promise<ServiceCard[]> {
  const rows = await cached("getServices", () =>
    sanityClient.fetch(SERVICES_QUERY),
  );
  return rows.map((s) => ({
    name: pick(s.name, lang)!,
    cardDescription: pick(s.cardDescription, lang)!,
    cardButtonText: pick(s.cardButtonText, lang)!,
    cardIconUrl: s.cardIconUrl ?? null,
    slug: pickDeep(s.slug, lang, (v) => v?.current) ?? "",
  }));
}

// ── Navigation ────────────────────────────────────────────────────────────────
// Moved out of Layout.astro so every Sanity query lives in one module. (TypeGen
// does read .astro files, but this config's `path` glob only covers .ts/.tsx.)

const NAV_PROJECTION = /* groq */ `{
  "items": items[]{
    labels,
    "page": page->{ isHomepage, translations }
  }
}`;

export const NAVIGATION_QUERY = defineQuery(`{
    "headerNav": *[_type == "navigation" && navId.current == "header"][0]${NAV_PROJECTION},
    "footerNav": *[_type == "navigation" && navId.current == "footer"][0]${NAV_PROJECTION}
  }`);

type RawNav = NonNullable<NAVIGATION_QUERY_RESULT["headerNav"]>;

function toNav(nav: RawNav | null, lang: Locale): { items: NavItem[] } | null {
  if (!nav) return null;
  return {
    items: (nav.items ?? []).map((i) => ({
      label: pick(i.labels, lang)!,
      page: {
        isHomepage: i.page?.isHomepage ?? false,
        slug: pickDeep(i.page?.translations, lang, (t) => t?.slug?.current),
      },
    })),
  };
}

export async function getNavigation(lang: Locale) {
  const d = await cached("getNavigation", () =>
    sanityClient.fetch(NAVIGATION_QUERY),
  );
  return {
    headerNav: toNav(d.headerNav, lang),
    footerNav: toNav(d.footerNav, lang),
  };
}
