import type { Locale } from "@i18n/config";

// ── Routing ───────────────────────────────────────────────────────────────────

/** Returned by getAllPaths() — one entry per routable document.
 *  Used by getStaticPaths() in [slug].astro and [lang]/[slug].astro. */
export type UnifiedPath = {
  type: "page" | "service" | "property" | "post";
  enSlug: string;
  slugs: Partial<Record<Locale, string>>;
};

// ── Page content ──────────────────────────────────────────────────────────────

/** seoSettings page — SEO fields only, no visual content yet. */
export type PageContent = {
  title: string;
  metaTitle: string | null;
  metaDescription: string | null;
  ogImageUrl: string | null;
};

export type PTSpan = { _key: string; _type: "span"; text: string; marks: string[] };
export type PTBlock = { _key: string; _type: "block"; style: string; listItem?: "bullet" | "number"; level?: number; children: PTSpan[] };

export type LegalPageData = {
  heading: string | null;
  body: PTBlock[] | null;
};

export type ServicePageData = {
  title: string;        // pageTitle — hero h1 (localized)
  enTitle: string | null; // pageTitle in English — for email subject
  pageHeading: string;  // pageHeading — section heading below hero
  pageSubtitle: string | null;
  description: PTBlock[] | null;
  featureLists: {
    title: string;
    items: { emoji: string | null; title: string; description: string }[];
  }[];
  ctaText: string | null;        // quote above the button
  cardButtonText: string | null; // button label
  agentQuote: string | null;     // agent quote — used in section below CTA
  ctaHref: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  slugs: Partial<Record<Locale, string>>;
  imageDesktop: { url: string; width: number; height: number } | null;
  imageMobile: { url: string; width: number; height: number } | null;
  formMessagePlaceholder: string | null;
  formSubmitText: string | null;
};

// ── Components ────────────────────────────────────────────────────────────────

export type NavItem = {
  label: string;
  page: { isHomepage: boolean; slug: string | null };
};

export type ContactInfo = {
  locationName: string | null;
  address: string;
  phone: string;
  email: string;
  advisorName: string;
  advisorTitle: string | null;
};

export type Review = {
  name: string;
  location: string;
  text: string;
  photoUrl: string | null;
};

export type Activity = {
  name: string;
  buttonText: string;
  url: string;
  imageUrl: string | null;
  alt: string | null;
};

export type Property = {
  // — shared by card and detail —
  title: string;
  enTitle?: string | null;
  slug: string;
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  featured: boolean;
  // `key` is a Sanity slug field — GROQ returns it as { current }, not a bare string.
  status: { name: string; key: { current: string } } | null;
  labels: { name: string; key: { current: string } }[];
  propertyType: { name: string } | null;
  images: string[];
  // — detail-only (absent on card queries) —
  galleryImages?: { url: string; alt: string | null }[];
  description?: PTBlock[] | null;
  year?: number | null;
  features?: { name: string }[] | null;
  updatedAt?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  videoUrl?: string | null;
  virtualTourUrl?: string | null;
};

export function propertyImageAlt(
  image: { alt: string | null },
  index: number,
  title: string
): string {
  if (image.alt) return image.alt;
  return index === 0 ? title : `${title} ${index + 1}`;
}


export type Post = {
  // — shared by card and detail —
  title: string;
  enTitle?: string | null;
  slug: string;
  description: string | null;
  mainImage: string | null;
  mainImageAlt: string | null;
  publishedAt: string;
  tag: { name: string } | null;
  tagRef?: string | null;
  tagSlug?: string | null;
  featured?: boolean;
  // — detail-only (absent on card queries) —
  body?: unknown[] | null;
  faq?: { question: string; answer: string }[] | null;
  ctaTitle?: string | null;
  ctaText?: unknown[] | null;
  ctaButton?: {
    label: string;
    page: { _type: string; isHomepage: boolean; slug: string | null } | null;
  } | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
};

export type HomePageData = {
  heroTitle:         string | null;
  heroSubtitle:      string | null;
  heroBtn1:          string | null;
  heroBtn1Href:      string | null;
  heroBtn2:          string | null;
  heroBtn2Href:      string | null;
  resortTitle:       string | null;
  resortSubtitle:    string | null;
  resortDescription: string | null;
  resortImageAlt:    string | null;
  listingsTitle:     string | null;
  listingsSubtitle:  string | null;
  listingsViewAll:   string | null;
  servicesTitle:     string | null;
  servicesSubtitle:  string | null;
  activitiesTitle:   string | null;
  activitiesSubtitle:string | null;
  reviewsTitle:      string | null;
  reviewsSubtitle:   string | null;
  contactTitle:      string | null;
  contactSubtitle:   string | null;
  blogTitle:         string | null;
  blogSubtitle:      string | null;
  blogViewAll:       string | null;
};


export type SellersTextsData = {
  title:    string | null;
  enTitle:  string | null;
  subtitle: string | null;
};

export type ContactTextsData = {
  title:    string | null;
  subtitle: string | null;
};

export type ListingsTextsData = {
  pageTitle:       string | null;
  pageSubtitle:    string | null;
  priceOnRequest:  string | null;
  photos:          string | null;
  bedroom:         string | null;
  bath:            string | null;
  areaSize:        string | null;
  propertyType:    string | null;
  price:           string | null;
  propertyStatus:  string | null;
  yearBuilt:       string | null;
  features:        string | null;
  description:     string | null;
  details:         string | null;
  video:           string | null;
  virtualTour:     string | null;
  readMore:        string | null;
  readLess:        string | null;
  allPhotos:       string | null;
  otherProperties: string | null;
};

export type BlogTextsData = {
  pageTitle:    string | null;
  pageSubtitle: string | null;
  relatedPosts: string | null;
  ctaReplyNote: string | null;
};

export type ServiceCard = {
  name: string;
  cardDescription: string;
  cardButtonText: string;
  cardIconUrl: string | null;
  slug: string;
};
