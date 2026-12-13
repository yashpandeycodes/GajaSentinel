import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { SITE_CONFIG } from "@/config/site";
import { AppProviders } from "@/providers/app-providers";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const FULL_PROJECT_TITLE = `${SITE_CONFIG.officialName} · ${SITE_CONFIG.tagline}`;
const PROJECT_DESCRIPTION =
  "AI-powered Human-Elephant Conflict Intelligence and Dynamic Forest Response Coordination Platform.";
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://gajasentinel.vercel.app";
const OG_IMAGE_PATH = "/images/odisha-corridor-hero.jpg";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ECEFE9" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1A14" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_CONFIG.name,
  title: {
    default: FULL_PROJECT_TITLE,
    template: `%s · ${SITE_CONFIG.officialName}`,
  },
  description: PROJECT_DESCRIPTION,
  alternates: {
    canonical: "./",
  },
  keywords: [
    "GajaSentinel",
    "Human-Elephant Conflict",
    "Forest Operations",
    "Wildlife Response Coordination",
    "Odisha Forestry",
    "Geospatial Intelligence",
  ],
  authors: [{ name: `${SITE_CONFIG.name} Engineering Team` }],
  creator: SITE_CONFIG.name,
  openGraph: {
    type: "website",
    siteName: SITE_CONFIG.officialName,
    title: FULL_PROJECT_TITLE,
    description: PROJECT_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: "GajaSentinel — Odisha Human-Elephant Conflict Intelligence",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: FULL_PROJECT_TITLE,
    description: PROJECT_DESCRIPTION,
    images: [OG_IMAGE_PATH],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground flex flex-col">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
