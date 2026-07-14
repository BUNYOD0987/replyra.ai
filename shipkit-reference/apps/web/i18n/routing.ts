import { defineRouting } from "next-intl/routing"

export const routing = defineRouting({
  // A list of all locales that are supported
  locales: ["ru", "en", "uz"],

  // Used when no locale matches
  defaultLocale: "ru",

  // Always show locale prefix in URL (e.g., /ru/about, /en/about)
  localePrefix: "always",
})

// Export locale types for TypeScript
export type Locale = (typeof routing.locales)[number]
