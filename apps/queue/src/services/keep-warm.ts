import * as Sentry from "@sentry/node"

/**
 * Самопроверка сайта: открываем главные страницы тем же путём, что посетитель.
 *
 * Появилась как подогрев Vercel — функции там засыпали между визитами, и
 * первый посетитель ждал холодного старта (из Ташкента 1,6–9,8 с вместо
 * 0,7 с, замер 10.09.2026). С 11.11.2026 сайт живёт на своём сервере и не
 * засыпает; задача осталась, потому что провал уходит в Sentry — это сигнал
 * «сайт не открывается» изнутри, в дополнение к внешнему монитору.
 *
 * Только для https-адреса: локально WEB_URL указывает на dev-сервер, будить
 * его незачем.
 */
const PAGES = ["/ru", "/uz", "/en", "/ru/login"]

/**
 * Итог одного прогона. `pages` — сколько страниц пытались открыть (0 — подогрев
 * пропущен, адрес не https), `failed` — какие не открылись и почему.
 * Пропуск и провал раньше выглядели одинаково — нулём, и отличить «не нужно»
 * от «сломалось» было нельзя.
 */
export type WarmResult = { pages: number; failed: string[] }

export async function warmWeb(webUrl = process.env.WEB_URL ?? ""): Promise<WarmResult> {
  if (!webUrl.startsWith("https://")) return { pages: 0, failed: [] }
  const base = webUrl.replace(/\/$/, "")
  const results = await Promise.allSettled(
    PAGES.map((p) =>
      fetch(base + p, {
        signal: AbortSignal.timeout(20_000),
        headers: { "user-agent": "replyra-keep-warm" },
      }).then(async (r) => {
        // Тело читаем, чтобы соединение закрылось чисто и рендер дошёл до конца.
        await r.arrayBuffer()
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
      }),
    ),
  )
  const failed: string[] = []
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      failed.push(`${PAGES[i]}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`)
    }
  })
  return { pages: PAGES.length, failed }
}

/** Куда сообщать о смене состояния подогрева. Отдельно — чтобы тест был герметичным. */
export type WarmReporter = {
  down: (failed: string[]) => void
  up: () => void
}

const defaultReporter: WarmReporter = {
  down(failed) {
    const message = `[queue] подогрев веба не проходит: ${failed.join("; ")}`
    console.error(message)
    Sentry.captureMessage(message, { level: "error", tags: { task: "warm-web" } })
  },
  up() {
    console.log("[queue] подогрев веба снова проходит")
  },
}

/**
 * Сколько прогонов подряд должно не пройти, прежде чем поднимать тревогу.
 * Одиночный сбой, пока контейнер сайта пересоздаётся при деплое, — не
 * авария, а 8 минут без единой открытой страницы — уже она.
 */
const DOWN_AFTER = 2

// Состояние между прогонами живёт в памяти воркера: после рестарта счёт
// начинается заново, и затянувшийся сбой будет замечен через DOWN_AFTER прогонов.
let failures = 0
let reportedDown = false

/**
 * Подогрев с наблюдаемым результатом. Раньше итог warmWeb выбрасывался, а
 * задача ставится с removeOnComplete/removeOnFail — сломайся подогрев
 * (адрес, блокировка по user-agent, таймауты), никто бы не узнал.
 *
 * Сообщаем только о смене состояния — «сломался» и «починился». При лежащем
 * сайте прогон раз в 4 минуты иначе дал бы 360 одинаковых записей в сутки в
 * лог и Sentry. По той же причине задача не бросает исключение: у очереди
 * attempts: 5, провал превратился бы в серию повторных запросов и запись в
 * platform_errors на каждый прогон.
 */
export async function keepWarm(
  report: WarmReporter = defaultReporter,
  webUrl?: string,
): Promise<WarmResult> {
  const r = await warmWeb(webUrl)
  if (r.pages === 0) return r
  if (r.failed.length > 0) {
    failures++
    if (failures >= DOWN_AFTER && !reportedDown) {
      reportedDown = true
      report.down(r.failed)
    }
  } else {
    failures = 0
    if (reportedDown) {
      reportedDown = false
      report.up()
    }
  }
  return r
}

/** Только для тестов: сбросить память о прошлых прогонах. */
export function resetKeepWarmState(): void {
  failures = 0
  reportedDown = false
}
