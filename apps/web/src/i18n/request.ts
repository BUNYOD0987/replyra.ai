import { hasLocale } from "next-intl"
import { getRequestConfig } from "next-intl/server"
import { routing } from "./routing"

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // Без явной таймзоны format.dateTime берёт зону сервера — на Vercel это
    // UTC, и время сообщений в «Диалогах» показывалось на 5 часов назад.
    // Продукт целиком для Узбекистана, поэтому зона фиксированная.
    timeZone: "Asia/Tashkent",
  }
})
