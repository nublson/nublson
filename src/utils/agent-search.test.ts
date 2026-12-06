import { describe, expect, it } from "vitest";
import {
  agentSearchMeta,
  searchResultsToMarkdown,
  withAgentFrontMatter,
} from "./agent-search";

const BASE = "https://example.com/";

describe("agentSearchMeta", () => {
  it("advertises the templated endpoint and its usage", () => {
    expect(agentSearchMeta(BASE)).toEqual({
      "agent:endpoint": "https://example.com/.well-known/search?q={query}",
      "agent:method": "GET",
      "agent:instructions": expect.stringContaining("{query}"),
      "agent:documentation": "https://example.com/llms.txt",
    });
  });
});

describe("withAgentFrontMatter", () => {
  it("opens front matter when the document has none", () => {
    const out = withAgentFrontMatter("# Home\n", BASE);
    expect(out).toMatch(
      /^---\nagent:\n {2}endpoint: "https:\/\/example\.com\/\.well-known\/search\?q=\{query\}"\n/,
    );
    expect(out).toMatch(/\n---\n\n# Home\n$/);
  });

  it("adds the agent block inside existing front matter", () => {
    const out = withAgentFrontMatter(
      "---\ntitle: Hello\n---\n\n# Hello\n",
      BASE,
    );
    expect(out.startsWith("---\ntitle: Hello\nagent:\n")).toBe(true);
    expect(out).toMatch(
      / {2}documentation: "https:\/\/example\.com\/llms\.txt"\n---\n\n# Hello\n$/,
    );
    expect(out.match(/^---$/gm)).toHaveLength(2);
  });
});

describe("searchResultsToMarkdown", () => {
  it("lists results under the search heading", () => {
    expect(
      searchResultsToMarkdown("notion", [
        {
          title: "Notionic",
          slug: "notionic",
          url: "https://example.com/projects/notionic",
          description: "A Notion renderer.",
          publishedDate: "2026-10-19T10:00:00.000Z",
          category: "Open source",
        },
        {
          title: "Bare",
          slug: "bare",
          url: "https://example.com/writings/bare",
        },
      ]),
    ).toBe(
      "# Search results for: notion\n\n" +
        "- [Notionic](https://example.com/projects/notionic) (2026-10-19) [Open source]: A Notion renderer.\n" +
        "- [Bare](https://example.com/writings/bare)\n",
    );
  });

  it("escapes brackets in titles so the link stays intact", () => {
    expect(
      searchResultsToMarkdown("why", [
        {
          title: "Why [ matters \\ [a]",
          slug: "why",
          url: "https://example.com/writings/why",
        },
      ]),
    ).toContain(
      "- [Why \\[ matters \\\\ \\[a\\]](https://example.com/writings/why)\n",
    );
  });

  it("says so when nothing matched", () => {
    expect(searchResultsToMarkdown("zzz", [])).toBe(
      "# Search results for: zzz\n\nNo posts matched. Try a shorter or different term.\n",
    );
  });

  it("keeps a multi-line query on the heading line", () => {
    expect(searchResultsToMarkdown("a\n\n# b", [])).toMatch(
      /^# Search results for: a # b\n\n/,
    );
  });
});
