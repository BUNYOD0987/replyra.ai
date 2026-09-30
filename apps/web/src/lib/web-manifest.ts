import type { MetadataRoute } from "next"

/** Ключи раздела `manifest` в messages/*.json. */
type ManifestKey =
  | "description"
  | "conversations"
  | "conversationsDesc"
  | "knowledge"
  | "knowledgeDesc"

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
 * Свой манифест на каждый язык: /{locale}/manifest.webmanifest, ссылку на него
 * ставит [locale]/layout.tsx. Раньше манифест был один и только русский:
 * узбекоязычный владелец, установивший приложение с /uz, получал русские
 * описание и ярлыки, а при каждом запуске — русский кабинет.
 */
export function buildManifest(
  locale: string,
  t: (key: ManifestKey) => string,
): MetadataRoute.Manifest {
  return {
    // Личность приложения для браузера — одна на все языки. Значение — прежний
    // start_url: пока id не было, браузер брал его, и уже установленные копии
    // знают приложение именно так. Сменить id — значит оставить их навсегда
    // со старым манифестом.
    id: "/ru/app/dashboard",
    // Имя одно на все языки: при смене имени браузер спрашивает человека,
    // доверяет ли он «новому» приложению, — а язык в кабинете переключают.
    name: "Replyra.AI",
    short_name: "Replyra",
    description: t("description"),
    lang: locale,
    // Opening the installed app lands on work, not on the marketing page.
    start_url: `/${locale}/app/dashboard`,
    // Весь сайт — внутри приложения. По умолчанию scope — папка start_url
    // (/ru/app/), и вход, смена языка или ссылка на главную открывались с
    // адресной строкой браузера, будто человек из приложения вышел.
    scope: "/",
    display: "standalone",
    orientation: "any",
    // Фон «Мессенджера»: заставка установленного приложения и строка
    // состояния совпадают с первым экраном, без чёрной вспышки старого дизайна.
    background_color: "#f5f6f3",
    theme_color: "#f5f6f3",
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
        name: t("conversations"),
        short_name: t("conversations"),
        description: t("conversationsDesc"),
        url: `/${locale}/app/conversations`,
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
      {
        name: t("knowledge"),
        short_name: t("knowledge"),
        description: t("knowledgeDesc"),
        url: `/${locale}/app/knowledge`,
        icons: [{ src: "/icon-192.png", sizes: "192x192" }],
      },
    ],
  }
}
