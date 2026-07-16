import { createClient } from "@sanity/client";

// Read-only Sanity client for the public site. Configured directly here (no
// @sanity/astro integration — that one exists for the embedded Studio and
// visual editing, neither of which this site uses, and it drags the whole
// `sanity` package into the frontend via mandatory peers).
// All reads run at build time; the Deploy button in Studio triggers a rebuild.
export const sanityClient = createClient({
  projectId: "nr9v3mei",
  dataset: "production",
  apiVersion: "2026-04-10",
  useCdn: true,
  perspective: "published",
});
