import type { PostToolItem } from "@/utils/mcp-content";

/**
 * Search for Agents: a site-wide search endpoint agents can call instead of
 * crawling. Served at `/.well-known/search?q=` as Markdown, advertised in
 * every HTML page's `<head>` (`agent:*` meta tags) and in every negotiated
 * Markdown response (`agent:` front-matter block).
 */
export const AGENT_SEARCH_PATH = "/.well-known/search";

const INSTRUCTIONS =
  "Search writing and projects by title, description or category. Replace {query} with URL-encoded search terms; results are Markdown links.";

export type AgentSearchDescriptor = {
  endpoint: string;
  method: "GET";
  instructions: string;
  documentation: string;
};

export function agentSearchDescriptor(baseUrl: string): AgentSearchDescriptor {
  const base = baseUrl.replace(/\/$/, "");
  return {
    endpoint: `${base}${AGENT_SEARCH_PATH}?q={query}`,
    method: "GET",
    instructions: INSTRUCTIONS,
    documentation: `${base}/llms.txt`,
  };
}

/** `<meta name="agent:*">` tags, for Next.js `metadata.other`. */
export function agentSearchMeta(baseUrl: string): Record<string, string> {
  const search = agentSearchDescriptor(baseUrl);
  return {
    "agent:endpoint": search.endpoint,
    "agent:method": search.method,
    "agent:instructions": search.instructions,
    "agent:documentation": search.documentation,
  };
}

function agentFrontMatterLines(baseUrl: string): string[] {
  const search = agentSearchDescriptor(baseUrl);
  return [
    "agent:",
    `  endpoint: ${JSON.stringify(search.endpoint)}`,
    `  method: ${search.method}`,
    `  instructions: ${JSON.stringify(search.instructions)}`,
    `  documentation: ${JSON.stringify(search.documentation)}`,
  ];
}

/**
 * Adds the `agent:` block to a Markdown document's front matter, opening one
 * when the document has none.
 */
export function withAgentFrontMatter(
  markdown: string,
  baseUrl: string,
): string {
  const lines = agentFrontMatterLines(baseUrl).join("\n");

  if (markdown.startsWith("---\n")) {
    const close = markdown.indexOf("\n---", 4);
    if (close !== -1) {
      return `${markdown.slice(0, close)}\n${lines}${markdown.slice(close)}`;
    }
  }

  return `---\n${lines}\n---\n\n${markdown}`;
}

/** Link text is plain Notion copy: escape what would end or nest the link. */
function escapeLinkText(text: string): string {
  return text.replace(/[\\[\]]/g, "\\$&");
}

function resultLine(item: PostToolItem): string {
  const date = item.publishedDate
    ? ` (${item.publishedDate.slice(0, 10)})`
    : "";
  const category = item.category ? ` [${item.category}]` : "";
  const description = item.description ? `: ${item.description}` : "";
  return `- [${escapeLinkText(item.title)}](${item.url})${date}${category}${description}`;
}

export function searchResultsToMarkdown(
  query: string,
  results: PostToolItem[],
): string {
  // One line: a query with line breaks must not add Markdown blocks.
  const heading = `# Search results for: ${query.replace(/\s+/g, " ").trim()}`;
  const body =
    results.length === 0
      ? "No posts matched. Try a shorter or different term."
      : results.map(resultLine).join("\n");
  return `${heading}\n\n${body}\n`;
}
