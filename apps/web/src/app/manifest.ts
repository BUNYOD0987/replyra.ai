import type { MetadataRoute } from "next"

/**
 * Installability, on every desktop and phone, without an app store.
 *
 * The previous manifest declared one SVG icon and nothing else. Browsers accept
 * that as metadata but will not offer to INSTALL the app: Chrome wants raster
 * icons at 192 and 512, and Android/Windows want a `maskable` variant they can
 * crop to a circle or squircle without slicing the letter off. Without those,
 * "install app" simply never appears — which is why the app could not be
 * installed anywhere despite already having a manifest.
 *
 * Served at /manifest.webmanifest by Next.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Replyra.AI — ИИ-агенты для вашего бизнеса",
    short_name: "Replyra",
    description:
      "Отвечает клиентам в Telegram и на сайте по вашим документам. Диалоги, база знаний и CRM в одном месте.",
    // Opening the installed app lands on work, not on the marketing page.
    start_url: "/ru/app/dashboard",
    display: "standalone",
    orientation: "any",
    // Фон «Мессенджера»: заставка установленного приложения и строка
    // состояния совпадают с первым экраном, без чёрной вспышки старого дизайна.
    background_color: "#f5f6f3",
    theme_color: "#f5f6f3",
    lang: "ru",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    ],
    // Right-click on the dock or taskbar icon jumps straight to the two
    // screens the owner actually opens the app for.
    shortcuts: [
      {
        name: "Диалоги",
        short_name: "Диалоги",
        description: "Переписки клиентов с агентом",
        url: "/ru/app/conversations",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "База знаний",
        short_name: "База знаний",
        description: "Документы, по которым отвечает агент",
        url: "/ru/app/knowledge",
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
    ],
  }
}
