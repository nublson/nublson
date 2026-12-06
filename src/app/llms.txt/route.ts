import { getAllPublishedPostsForFeed } from "@/services/notion";
import { agentSearchDescriptor } from "@/utils/agent-search";
import { projectPublicUrl } from "@/utils/project-links";
import { SITE_DESCRIPTION } from "@/utils/site";

export const revalidate = 10;

function formatSection(
  base: string,
  pathPrefix: "/writings" | "/projects",
  posts: Awaited<ReturnType<typeof getAllPublishedPostsForFeed>>,
): string {
  if (posts.length === 0) return "";

  const lines = posts.map((post) => {
    const url =
      pathPrefix === "/projects"
        ? projectPublicUrl(base, post)
        : `${base}${pathPrefix}/${post.slug}`;
    const description = post.description ? `: ${post.description}` : "";
    return `- [${post.title}](${url})${description}`;
  });

  return lines.join("\n");
}

export async function GET() {
  const base = process.env.BASE_URL!.replace(/\/$/, "");
  const databaseId = process.env.NOTION_DATABASE_CONTENT_ID!;

  const [blogPosts, workPosts] = await Promise.all([
    getAllPublishedPostsForFeed(databaseId, "Blog"),
    getAllPublishedPostsForFeed(databaseId, "Project"),
  ]);

  const search = agentSearchDescriptor(base);

  const sections = [
    "# Nubelson Fernandes",
    `> ${SITE_DESCRIPTION}`,
    "",
    "## Search",
    `- [Search writing and projects](${search.endpoint}): ${search.instructions}`,
    "",
    "## Writing",
    formatSection(base, "/writings", blogPosts),
    "",
    "## Projects",
    formatSection(base, "/projects", workPosts),
  ];

  return new Response(`${sections.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "s-maxage=10, stale-while-revalidate=59",
    },
  });
}
