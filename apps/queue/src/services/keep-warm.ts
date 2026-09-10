/**
 * Подогрев веба на Vercel.
 *
 * Трафика пока мало, и функции Vercel засыпают между визитами. Первый
 * посетитель после паузы ждал холодного старта: из Ташкента лендинг
 * открывался за 1,6–9,8 с вместо 0,7 с (замер 10.09.2026). Запрос раз в
 * несколько минут держит экземпляр живым — стоит копейки и не требует
 * платного крона Vercel.
 *
 * Только для https-адреса: локально WEB_URL указывает на dev-сервер, будить
 * его незачем.
 */
const PAGES = ["/ru", "/uz", "/en", "/ru/login"]

export async function warmWeb(webUrl = process.env.WEB_URL ?? ""): Promise<number> {
  if (!webUrl.startsWith("https://")) return 0
  const base = webUrl.replace(/\/$/, "")
  const results = await Promise.allSettled(
    PAGES.map((p) =>
      fetch(base + p, {
        signal: AbortSignal.timeout(20_000),
        headers: { "user-agent": "replyra-keep-warm" },
      }).then((r) => {
        // Тело читаем, чтобы соединение закрылось чисто и рендер дошёл до конца.
        return r.arrayBuffer().then(() => r.ok)
      }),
    ),
  )
  return results.filter((r) => r.status === "fulfilled" && r.value).length
}
