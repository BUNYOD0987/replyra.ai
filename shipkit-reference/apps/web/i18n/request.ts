import { getRequestConfig } from "next-intl/server"
import { hasLocale } from "next-intl"
import { routing } from "./routing"

export default getRequestConfig(async ({ requestLocale }) => {
  // Get the locale from the request (from URL segment)
  const requested = await requestLocale

  // Validate that the incoming locale parameter is valid
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale

  return {
    locale,
    // Load messages for the current locale (.po files will be automatically parsed)
    messages: (await import(`../messages/${locale}.po`)).default,
  }
})
