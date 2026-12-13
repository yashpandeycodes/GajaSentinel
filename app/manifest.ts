import type { MetadataRoute } from "next";
import { SITE_CONFIG } from "@/config/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_CONFIG.officialName} · ${SITE_CONFIG.tagline}`,
    short_name: SITE_CONFIG.name,
    description:
      "AI-powered Human-Elephant Conflict Intelligence and Dynamic Forest Response Coordination Platform.",
    start_url: "/",
    display: "standalone",
    background_color: "#0D1A14",
    theme_color: "#245C43",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
