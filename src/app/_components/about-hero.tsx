import { JsonLd } from "@/components/json-ld";
import Hero from "@/sections/hero";
import type { PageMetadata } from "@/utils/formatter";
import { personJsonLd } from "@/utils/person-schema";

export function AboutHero({ metadata }: { metadata: PageMetadata }) {
  return (
    <>
      <JsonLd data={personJsonLd(metadata, process.env.BASE_URL!)} />
      <Hero
        title={metadata.title}
        description={metadata.description}
        descriptionRichText={metadata.descriptionRichText}
      />
    </>
  );
}
