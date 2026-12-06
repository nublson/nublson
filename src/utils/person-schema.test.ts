import type { PageMetadata } from "@/utils/formatter";
import { describe, expect, it } from "vitest";
import { personJsonLd } from "./person-schema";

describe("personJsonLd", () => {
  it("links every profile and the current employer", () => {
    const person = personJsonLd(
      {
        title: "Nubelson Fernandes",
        role: "Product Engineer & Content Creator",
      } as PageMetadata,
      "https://nublson.com",
    );

    expect(person).toMatchObject({
      "@type": "Person",
      name: "Nubelson Fernandes",
      url: "https://nublson.com",
      jobTitle: "Product Engineer & Content Creator",
      worksFor: {
        "@type": "Organization",
        name: "Octo Health",
        url: "https://octohealth.com",
      },
    });
    expect(person.sameAs).toEqual(
      expect.arrayContaining([
        "https://www.linkedin.com/in/nublson",
        "https://x.com/nublson",
        "https://nublson.substack.com",
        "https://github.com/nublson",
      ]),
    );
  });
});
