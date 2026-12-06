import social from "@/data/social.json";
import type { PageMetadata } from "@/utils/formatter";
import { EMPLOYER } from "@/utils/site";

/**
 * schema.org Person for the Home and About heroes. `sameAs` lists every
 * profile so AI engines can match them to one entity.
 */
export function personJsonLd(metadata: PageMetadata, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: metadata.title,
    url,
    jobTitle: metadata.role,
    worksFor: { "@type": "Organization", ...EMPLOYER },
    sameAs: social.media
      .filter((item) => item.url.startsWith("https://"))
      .map((item) => item.url),
  };
}
