import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { HolidaySnow } from "@/components/holiday-snow";
import { JsonLd } from "@/components/json-ld";
import { SkipLink } from "@/components/skip-link";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WebmcpProvider } from "@/components/webmcp-provider";
import { agentSearchMeta } from "@/utils/agent-search";
import { TWITTER_CREATOR_HANDLE } from "@/utils/share-metadata";
import { SITE_DESCRIPTION } from "@/utils/site";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { Geist_Mono, Inter, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  axes: ["opsz"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BASE_URL!),
  title: {
    template: "%s | Nubelson Fernandes",
    default: "Nubelson Fernandes",
  },
  description: SITE_DESCRIPTION,
  alternates: {
    types: {
      "application/rss+xml": [
        { url: "/feed.xml", title: "Writing & projects" },
        { url: "/writings/feed.xml", title: "Writing" },
        { url: "/projects/feed.xml", title: "Projects" },
      ],
    },
  },
  openGraph: {
    siteName: "Nubelson Fernandes",
    locale: "en_US",
    type: "website",
    images: [{ url: "/apple-icon.png" }],
  },
  twitter: {
    card: "summary_large_image",
    creator: TWITTER_CREATOR_HANDLE,
    images: ["/apple-icon.png"],
  },
  other: agentSearchMeta(process.env.BASE_URL!),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* ARD discovery: rel="ard" is the normative relation; the
            predecessor rel="ai-catalog" is emitted for consumers that
            have not yet moved off it. Both point at the same manifest. */}
        <link rel="ard" href="/.well-known/ard.json" />
        <link rel="ai-catalog" href="/.well-known/ai-catalog.json" />
      </head>
      <body className="relative min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>
            <JsonLd
              data={{
                "@context": "https://schema.org",
                "@type": "WebSite",
                name: "Nubelson Fernandes",
                url: process.env.BASE_URL,
              }}
            />
            <SkipLink />
            <Header />
            <main
              id="main-content"
              tabIndex={-1}
              className="flex-1 wrapper flex flex-col items-start justify-start gap-14 max-md:gap-12 outline-none"
            >
              {children}
            </main>
            <Footer />
            <HolidaySnow />
            <SpeedInsights />
            <Analytics />
            <WebmcpProvider />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
