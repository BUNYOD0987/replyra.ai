import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Replyra.AI — AI chatbot platform",
    short_name: "Replyra.AI",
    description:
      "Build, test, and launch AI agents for your business. Built for Uzbekistan.",
    start_url: "/uz",
    display: "standalone",
    background_color: "#07090f",
    theme_color: "#07090f",
    icons: [],
  };
}
