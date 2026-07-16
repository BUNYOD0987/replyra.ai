import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Replyra.AI — AI chatbot platform",
    short_name: "Replyra.AI",
    description:
      "Build, test, and launch AI agents for your business. Built for Uzbekistan.",
    start_url: "/uz",
    display: "standalone",
    background_color: "#FDFCFA",
    theme_color: "#FDFCFA",
    icons: [{ src: "/icon.svg", type: "image/svg+xml", sizes: "any" }],
  };
}
