# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Before building or changing UI, read [`DESIGN.md`](DESIGN.md).

## Commands

```bash
pnpm dev            # Start development server
pnpm build          # Production build
pnpm lint           # ESLint (flat config, v9+)
pnpm type-check     # tsc --noEmit
pnpm test           # Vitest run (single pass)
pnpm test:watch     # Vitest watch mode
pnpm test:coverage  # Coverage report
```

Supabase (reactions, view counts): see [`supabase/README.md`](supabase/README.md). Common commands:

```bash
pnpm supabase:login      # one-time CLI auth
pnpm supabase:link       # link to hosted project
pnpm supabase:db:push    # apply migrations to remote
pnpm supabase:start      # local stack (Docker)
pnpm supabase:db:reset   # replay migrations locally
```

Run a single test file: `pnpm vitest run src/utils/formatter.test.ts`

## Architecture

**Stack:** Next.js App Router · React 19 · TypeScript (strict) · Tailwind CSS v4 · shadcn/Radix UI · Notion as CMS

**Content source:** All content (blog posts, work/projects, page hero sections) comes from Notion via `@notionhq/client`. The service layer lives entirely in `src/services/notion.tsx`. Data is filtered by `State === "Done"` and `Media === "Blog"` or `Media === "Project"` from a single Notion database (`NOTION_DATABASE_CONTENT_ID`, the Posts data source). Outside production (`VERCEL_ENV !== "production"`: preview deploys and development) rows in `State === "Preview"` show too, in Posts, Books and Gears alike; there is no separate preview database. A second database (`NOTION_DATABASE_GEARS_ID`) stores tools/gear items.

**Data flow:**
1. `src/services/notion.tsx` — Notion API queries, wrapped with React `cache()` for deduplication and `unstable_cache()` for server-side caching (`revalidate = 10`).
2. `getPageBlocks` fetches page bodies with notionic's `fetchBlocks` (10 requests in flight per level, max nesting depth 5) and rewrites uploaded image URLs to the `/api/notion-image` proxy. `src/lib/map-pool.ts` bounds other concurrent work (thumbnail blurs).
3. App route Server Components call service functions directly; no client-side data fetching.
4. **Hybrid SSR:** Index and slug `page.tsx` files are `async` and `await` non-list Notion content (hero + page/article blocks) so it lands in the initial HTML. Lists (`/projects`, `/writings`, `/gears`, Home's projects and posts, "More posts") are also awaited in parallel with the page, so they render without JS. Suspense + skeleton fallbacks (`src/components/skeletons/`) are used only for the interactive reactions row; its skeleton mirrors the real row's line boxes exactly. Avoid index `loading.tsx` — it would replace the whole page shell and hide awaited HTML from no-JS clients.

**ISR:** `/api/revalidate` accepts a POST with `?secret=REVALIDATION_SECRET` and revalidates all blog/work paths on demand (triggered from Notion automations).

**Routing:** `[slug]` dynamic segments under `/app/blog/` and `/app/work/`. Static params generated via `generateStaticParams()` at build time.

**Component rules:**
- Notion page bodies render with [notionic](https://notionic.dev)'s `NotionRenderer` in `src/sections/content.tsx`, which sets the article typography via `className`. Overrides: `src/components/notion-image.tsx` (`CoverImage`) `src/components/notion-code.tsx` (from the `@notionic` shadcn registry, highlighted on the server with shiki) wrapped in `withMermaid` so `mermaid` code blocks draw as diagrams, `src/components/notion-equation.tsx` (KaTeX, rendered on the server), and `src/components/notion-link.tsx`, which shows the linked site's favicon through `SiteFavicon`. Article demos are React components any post can use: register each once in `src/components/demos/index.ts` with its layout, and place it with a Notion embed of a URL ending in `/demos/<name>`. `src/components/notion-demo.tsx` frames it with the embed's caption (or the registry's `phoneHint` in its place on phones, for a demo readers tap there) and `DemoStage` (`src/components/demos/demo-stage.tsx`), whose layouts are `switch` (Before/After, where picking the one shown starts it over, with only the wrong or right mark in its place on phones), `pair` (wrong beside right, so the demo renders twice, each half about 270px wide; one at a time on phones) and `plain`; demos read which version to be with `useDemoVersion`, and play by themselves on touch (`input-zoom` with a mouse instead: on touch its field is real), over and over, with `usePlayedCursor` (`use-played-cursor.tsx`), which flips the switch after each run. `/dev/demos` shows every demo and layout in development. Hero/lede descriptions use the site's own `src/components/rich-text.tsx`; their links get the same favicon. Every link favicon goes through `SiteFavicon` → `src/services/favicon.ts` (notionic's `fetchLinkFavicon`, cached per host); `fetchBlocks`' `linkFavicons` is deliberately off, since it doesn't cache and would refetch every host each time blocks revalidate.
- `src/components/ui/` — shadcn primitives. Prefer extending these over creating parallel UI components.
- `src/sections/` — Full-page-width layout sections (hero, posts, projects).
- Client components are the exception, not the rule — currently: `theme-toggle`, `navigation-list`, `input-group`, `separator`, `ui/code-block`, `ui/hover-card`, `cover-image`, `demos/demo-stage`, `demos/safe-triangle`, `demos/drag-selection`, `demos/modal-jump`, `demos/fixed-frame`, `demos/input-zoom`, `demos/leave-a-note`, `demos/use-played-cursor`, `link-hover-card`, `link-preview-image`, `mermaid-diagram`, `project-icon-image`, `book-cover`, `book-strip`, `post-reactions`, `ai-elements/persona`, `ui/tooltip`, `webmcp-provider`, `holiday-snow`, `snow-toggle`.

**Holiday snow:** `src/lib/snow/` draws the seasonal snow. `engine.ts` runs the loop and tracks the page; the parts it steps share a `World` (`world.ts`): `snowballs.ts` (stacking, collapsing), `hand.ts` (pointer and touch), `impact.ts`, `flakes.ts`, `spills.ts` and `powder.ts`. `painter.ts` paints them with the shapes in `draw.ts`. It switches itself on by date (`season.ts`, 1 December to 6 January, checked in the browser), so there is no flag to manage. The first `[data-snow-ledge]` element on a page collects snow along its top edge. Snow keeps growing while the page is open (`profiles.ts` sets how high: never over the text above the ledge, shallow in front of the text column), and a full ledge spills off its corners onto the ground. Each of its three canvases repaints only when it has something new to show, and at about 30 fps when nothing but flakes moves. While it snows, `html[data-snowing]` keeps sideways swipes for rolling snow (`globals.css`). Falling flakes are stirred by a fast pointer or a thrown ball (`gust.ts`) and settle as a cap on balls left alone; `weight.ts` makes big balls fly less far, roll further and land harder; a ball that lands too hard bursts (`burst.ts`): it drives into the snow and breaks into chunks that fly, bounce and crumble, more, larger and slower ones the bigger it is; `alarmOf` in `balance.ts` drives the snowman's worried face and waving arms. Scrolling the ledge down into the ground merges the two (`impact.ts`, with the rules in `merge.ts`): column by column its snow is handed to the ground's bank, the ledge is left bare, and snow comes back to it in patches seconds later. What stands on the ledge moves to the ground as well (`Ball.place`), whole at a slow scroll; the harder they meet, the more balls of a snowman break, lowest first (`breaking`). On the way back up the bare ledge just slips out. `jolt.ts` makes both banks give where they touch. A snowman that breaks leaves all it wore (`remains.ts`): arms, eyes, carrot and scarf fly off as pieces of their own, which can be picked up, thrown or pushed. On the ledge new snow covers them in a minute or two, and sweeping it away uncovers them; on the ground they always stay on top. The latest 40 are kept (`MOST_REMAINS`). Lifting a head off by hand leaves nothing. Snow is drawn like an illustration, in two flat neutral tones: `hills.ts` finds the hills, and `draw.ts` lights the left side of each, with a grainy edge where the shade begins. `scene.ts` sets out two loose starter balls clear of the text, and keeps what a visitor builds, and what is left of it, in `localStorage` (`snow:kept`, per page, 45 days), so it's still there after navigating, reloading or resizing. Grabbing uses Motion's `PanSession`, since a ball drawn on a canvas has no element for `drag()`.

**Styling:** Tailwind CSS v4 via `@tailwindcss/postcss`. Theme tokens are CSS variables in `src/app/globals.css` using oklch color space. Dark mode is class-based (`.dark`). Use `cn()` from `src/lib/utils.ts` for conditional class merging.

**Path alias:** `@/*` → `src/*`

**Testing:** Vitest + jsdom + Testing Library. Coverage excludes app routes and services (those hit real Notion APIs). Test files live alongside source files as `*.test.ts(x)`.

**SEO:** `generateMetadata()` is defined on every route. Helpers in `src/utils/metadata.ts` and `src/utils/share-metadata.ts`. RSS feeds at `/feed.xml`, `/blog/feed.xml`, `/work/feed.xml`.

## Environment Variables

Copy `.env.example` to `.env`. Required vars:

| Variable | Purpose |
|---|---|
| `BASE_URL` | Site origin URL |
| `NOTION_ACCESS_TOKEN` | Notion integration token |
| `NOTION_DATABASE_CONTENT_ID` | Blog + work posts database |
| `NOTION_DATABASE_GEARS_ID` | Gears/tools database |
| `NOTION_PAGE_HOME_ID` | Homepage hero Notion page |
| `NOTION_PAGE_ABOUT_ID` | About page Notion page |
| `NOTION_PAGE_WORK_ID` | Work section header page |
| `NOTION_PAGE_BLOG_ID` | Blog section header page |
| `NOTION_DATABASE_BOOKS_ID` | Books data source (`/books`; same field names as the content database) |
| `NOTION_PAGE_BOOKS_ID` | Books section header page |
| `REVALIDATION_SECRET` | Token for ISR webhook |

Optional: `NOTION_SLUG_PROPERTY=Slug` — if set, slug lookups use this Notion property instead of scanning all records.

Optional: `NOTION_EMBED_HOSTS=figma.com,sanding.space` — hosts (subdomains included) whose Notion embeds load live in notionic's sandboxed iframe; other embeds render as preview cards. The site's own host is always dropped (`src/lib/embed-hosts.ts`). Figma only frames `embed.figma.com` URLs.

## Branch Workflow

`develop` is the default integration branch. Open PRs against `develop`; `main` is for production promotion only.
