import {
  createImageUrlBuilder,
  type SanityImageSource,
} from "@sanity/image-url";
import { sanityClient } from "./sanity";

// Sanity CDN URL builder. Unlike hand-built `asset->url + "?w=N"`, this applies
// the hotspot/crop the editor set in Studio — but only when the source is the
// raw image object (with asset._ref + hotspot), not a bare URL string.
//
// Site images go through Astro's <Image> (Sharp at build time), which crops
// centred and knows nothing about hotspot; those keep using asset->url. urlFor
// is for images Sanity itself must crop — currently only og:image.
const builder = createImageUrlBuilder(sanityClient);
export const urlFor = (source: SanityImageSource) => builder.image(source);
