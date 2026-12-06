import { fetchAllPostItems } from "@/services/content-tools";
import {
  agentSearchDescriptor,
  searchResultsToMarkdown,
} from "@/utils/agent-search";
import { searchPosts } from "@/utils/mcp-content";
import { estimateMarkdownTokens } from "@/utils/pages-to-markdown";
import type { NextRequest } from "next/server";

const MAX_QUERY_LENGTH = 200;

function markdown(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "s-maxage=10, stale-while-revalidate=59",
      "Access-Control-Allow-Origin": "*",
      "x-markdown-tokens": String(estimateMarkdownTokens(body)),
    },
  });
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim();

  if (!query || query.length > MAX_QUERY_LENGTH) {
    const { endpoint, instructions } = agentSearchDescriptor(
      process.env.BASE_URL!,
    );
    return markdown(
      `# Search\n\nUsage: \`GET ${endpoint}\` (1–${MAX_QUERY_LENGTH} characters).\n\n${instructions}\n`,
      400,
    );
  }

  const results = searchPosts(await fetchAllPostItems(), query);
  return markdown(searchResultsToMarkdown(query, results));
}
