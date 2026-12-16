import type { MetadataRoute } from "next";

// Colours are the Graphite paper token (design.md) as sRGB hex.
const PAPER = "#f7f6f3"; // --bg light, oklch(97.2% 0.004 85)

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Semesterly",
    short_name: "Semesterly",
    description: "Keeping up with school made easy.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: PAPER,
    theme_color: PAPER,
    categories: ["education", "productivity"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
