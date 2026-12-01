/**
 * Публичная страница статуса: /status. Смотрят все — без входа и без языка
 * в адресе, поэтому маршрут вынесен из [locale] и исключён из proxy.ts (как
 * страница чата c/): CSP ставим сами, кода на странице нет вовсе —
 * обновление сделано <meta refresh>, чтобы CSP мог запретить script-src.
 *
 * Вид — как у status.anthropic.com: баннер состояния, по компоненту строка
 * с 90-дневной полосой аптайма и процентом. Полосы честные: их пишет воркер
 * минутными замерами (apps/queue: services/status-monitor.ts → status_daily),
 * здесь они только читаются через /status/uptime API.
 *
 * Живые проверки на каждый запрос страницы остаются (сайт, /health API,
 * скрипт виджета): сегодняшняя полоса — по ним, а не по журналу, который
 * воркер допишет только в конце минуты. История читается через
 * SERVER_API_ORIGIN — прямой адрес VPS (см. lib/server-origin.ts).
 *
 * При Accept: application/json отдаётся тот же отчёт машиной — на случай
 * внешнего монитора аптайма: curl -H 'Accept: application/json' /status.
 */

import { SERVER_API_ORIGIN } from "@/lib/server-origin"

/** Проверка не должна держать страницу дольше 5 секунд: лучше «не отвечает», чем вечная загрузка. */
const TIMEOUT_MS = 5000

type CheckState = "ok" | "down"

type Check = {
  name: string
  state: CheckState
  /** Задержка опроса в мс — видна только когда дотянулись. */
  ms?: number
}

type Report = {
  /** Сводка по всем проверкам: ok, только если каждая — ok. */
  status: CheckState
  ts: number
  checks: Check[]
}

type ComponentKey = "web" | "api" | "db" | "widget"

/** День журнала: по каждому компоненту счётчики успешных и упавших замеров. */
type DayStats = Record<ComponentKey, { ok: number; fail: number }>

type History = Record<string, DayStats>

const DAY_MS = 24 * 3600_000
const HISTORY_DAYS = 90

async function runLiveChecks(): Promise<Report> {
  const checks: Check[] = []

  // «Сайт» — сама страница: она отдаётся этим же кодом, значит жива.
  checks.push({ name: "web", state: "ok" })

  // /health сам отвечает и за базу: 200 — API жив, json.db — жива база.
  let api: Check = { name: "api", state: "down" }
  let db: Check = { name: "db", state: "down" }
  const started = performance.now()
  try {
    const res = await fetch(`${SERVER_API_ORIGIN}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const ms = Math.round(performance.now() - started)
    const body = (await res.json().catch(() => null)) as { db?: string } | null
    api = { name: "api", state: res.ok ? "ok" : "down", ms }
    db = { name: "db", state: res.ok && body?.db === "ok" ? "ok" : "down", ms }
  } catch {
    // Оба остаются «не работают» — ровно то, что человек должен увидеть.
  }
  checks.push(api, db)

  // Скрипт, который владелец вставляет на свой сайт: тег <script src=…/widget/embed.js>.
  try {
    const w = performance.now()
    const res = await fetch(`${SERVER_API_ORIGIN}/widget/embed.js`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    checks.push({
      name: "widget",
      state: res.ok ? "ok" : "down",
      ms: Math.round(performance.now() - w),
    })
  } catch {
    checks.push({ name: "widget", state: "down" })
  }

  const status: CheckState = checks.every((c) => c.state === "ok") ? "ok" : "down"
  return { status, ts: Date.now(), checks }
}

/** Журнал воркера → карта по дню. Ошибки сети и старый API-деплой дают пустую историю — серые полосы. */
async function loadHistory(): Promise<History> {
  try {
    const res = await fetch(`${SERVER_API_ORIGIN}/status/uptime?days=${HISTORY_DAYS}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return {}
    const body = (await res.json()) as {
      history?: Array<{ day: string; [c: string]: { ok: number; fail: number } | unknown }>
    }
    const history: History = {}
    for (const row of body.history ?? []) {
      if (typeof row.day !== "string") continue
      history[row.day] = {
        web: row.web as DayStats["web"],
        api: row.api as DayStats["api"],
        db: row.db as DayStats["db"],
        widget: row.widget as DayStats["widget"],
      }
    }
    return history
  } catch {
    return {}
  }
}

/** День по Ташкенту — тот же ключ, каким его пишет воркер (UTC+5, без переходов). */
const tashkentDay = (ts: number): string => new Date(ts + 5 * 3600_000).toISOString().slice(0, 10)

/** Язык страницы — по Accept-Language, три языка сайта. */
const LABELS = {
  ru: {
    intl: "ru-RU",
    lang: "ru",
    title: "Статус",
    web: "Сайт",
    api: "API",
    db: "База данных",
    widget: "Виджет-скрипт",
    ok: "работает",
    down: "не работает",
    allOk: "Все системы работают",
    notOk: "Есть проблемы",
    noData: "нет данных",
    historySince: "История с",
    today: "Сегодня",
    updated: "Проверено в",
    refresh: "Обновляется каждую минуту",
    uptime: "аптайм",
    checksOne: "проверка",
    checksFew: "проверки",
    checksMany: "проверок",
    tz: "Ташкент",
    ms: "мс",
  },
  uz: {
    intl: "uz-UZ",
    lang: "uz",
    title: "Holat",
    web: "Sayt",
    api: "API",
    db: "Maʼlumotlar bazasi",
    widget: "Vidjet skripti",
    ok: "ishlayapti",
    down: "ishlamayapti",
    allOk: "Barcha tizimlar ishlayapti",
    notOk: "Muammolar bor",
    noData: "maʼlumot yoʻq",
    historySince: "Tarix:",
    today: "Bugun",
    updated: "Tekshirildi",
    refresh: "Har daqiqada yangilanadi",
    uptime: "uptime",
    checksOne: "tekshiruv",
    checksFew: "tekshiruv",
    checksMany: "tekshiruv",
    tz: "Toshkent",
    ms: "ms",
  },
  en: {
    intl: "en-GB",
    lang: "en",
    title: "Status",
    web: "Website",
    api: "API",
    db: "Database",
    widget: "Widget script",
    ok: "operational",
    down: "down",
    allOk: "All systems operational",
    notOk: "Some systems are down",
    noData: "no data",
    historySince: "History since",
    today: "Today",
    updated: "Checked at",
    refresh: "Refreshes every minute",
    uptime: "uptime",
    checksOne: "check",
    checksFew: "checks",
    checksMany: "checks",
    tz: "Tashkent",
    ms: "ms",
  },
} as const

type LabelKey = keyof typeof LABELS

function pickLocale(request: Request): LabelKey {
  const accepted = request.headers.get("accept-language")?.toLowerCase() ?? ""
  for (const prefix of ["ru", "uz", "en"]) {
    if (accepted.startsWith(prefix)) return prefix as LabelKey
  }
  return "ru"
}

/**
 * Цвет дня в полосе. Зелёный — без сбоев, оранжевый — редкие, красный —
 * частые, серый — нет замеров. Живой проверкой (она есть только у сегодняшнего
 * дня) можно закрыть день, которого журнал ещё не дописал.
 */
function barColor(stats: DayStats[ComponentKey] | undefined, live?: CheckState): string {
  if (!stats || stats.ok + stats.fail === 0) {
    return live === undefined ? "transparent" : live === "ok" ? "#1a9c5b" : "#d64545"
  }
  if (stats.fail === 0) return "#1a9c5b"
  const rate = stats.fail / (stats.ok + stats.fail)
  return rate <= 0.1 ? "#e8a13c" : "#d64545"
}

function render(report: Report, history: History, labels: (typeof LABELS)[LabelKey]): string {
  const overall = report.status === "ok"
  const liveByName = new Map(report.checks.map((c) => [c.name, c.state]))
  const fmtPercent = new Intl.NumberFormat(labels.intl, { maximumFractionDigits: 2 })
  const fmtCount = new Intl.NumberFormat(labels.intl)
  const fmtDay = new Intl.DateTimeFormat(labels.intl, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  })
  const fmtHistoryDate = new Intl.DateTimeFormat(labels.intl, {
    dateStyle: "medium",
    timeZone: "UTC",
  })
  const pluralRules = new Intl.PluralRules(labels.intl)

  const componentRow = (key: ComponentKey) => {
    const live = (liveByName.get(key) ?? "ok") as CheckState
    const today = tashkentDay(report.ts)
    // 90 полос: слева — начало доступного журнала, справа — сегодня.
    const slots = Array.from({ length: HISTORY_DAYS }, (_, i) =>
      tashkentDay(report.ts - (HISTORY_DAYS - 1 - i) * DAY_MS),
    )
    const observedDays = slots.filter((day) => {
      const stats = history[day]?.[key]
      return Boolean(stats && stats.ok + stats.fail > 0) || day === today
    })
    const firstObservedDay = observedDays[0]
    const bars = slots
      .map((day) => {
        const stats = history[day]?.[key]
        const dayLive = day === today ? live : undefined
        const hasData = Boolean(stats && stats.ok + stats.fail > 0) || dayLive !== undefined
        const color = barColor(stats, dayLive)
        const state = !hasData
          ? labels.noData
          : !stats || stats.ok + stats.fail === 0
            ? dayLive === "ok"
              ? "100%"
              : "0%"
            : stats.fail === 0
              ? "100%"
              : `${fmtPercent.format((1 - stats.fail / (stats.ok + stats.fail)) * 100)}%`
        return `<span class="bar${hasData ? "" : " no-data"}" style="background:${color}" title="${fmtDay.format(new Date(`${day}T12:00:00Z`))} — ${state}"></span>`
      })
      .join("")

    // Процент взвешен по числу проверок; серые дни без данных в расчёт не входят.
    let ok = 0
    let total = 0
    for (const day of slots) {
      const stats = history[day]?.[key]
      if (!stats) continue
      ok += stats.ok
      total += stats.ok + stats.fail
    }
    // Текущая проверка добавляется к журналу, который воркер допишет в конце минуты.
    ok += live === "ok" ? 1 : 0
    total += 1
    const checkWord =
      pluralRules.select(total) === "one"
        ? labels.checksOne
        : pluralRules.select(total) === "few"
          ? labels.checksFew
          : labels.checksMany
    const uptime = `${fmtPercent.format((ok / total) * 100)}% ${labels.uptime} · ${fmtCount.format(total)} ${checkWord}`
    const historyStart = firstObservedDay
      ? `${labels.historySince} ${fmtHistoryDate.format(new Date(`${firstObservedDay}T12:00:00Z`))}`
      : labels.noData

    const up = live === "ok"
    const dot = up ? "#1a9c5b" : "#d64545"
    const ms = report.checks.find((c) => c.name === key)?.ms
    const stateText = `${up ? labels.ok : labels.down}${ms === undefined ? "" : ` · ${ms} ${labels.ms}`}`

    return `<section class="component">
      <header><h2>${labels[key]}</h2><span class="state" style="color:${dot}">${stateText}</span></header>
      <div class="strip" role="img" aria-label="${uptime}">${bars}</div>
      <footer><span>${historyStart}</span><span>${labels.today}</span></footer>
      <p class="uptime">${uptime}</p>
    </section>`
  }

  const time = new Intl.DateTimeFormat(labels.intl, {
    timeZone: "Asia/Tashkent",
    dateStyle: "long",
    timeStyle: "medium",
  }).format(report.ts)

  return `<!doctype html>
<html lang="${labels.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="60">
<title>${labels.title} · Replyra.AI</title>
<style>
  :root { color-scheme: light dark }
  * { box-sizing: border-box }
  body {
    margin: 0; min-height: 100vh;
    font: 15px/1.5 "Onest", system-ui, sans-serif;
    background: #f5f6f3; color: #171b19;
  }
  @media (prefers-color-scheme: dark) {
    body { background: #0e110f; color: #ececec }
  }
  main { max-width: 44rem; margin: 0 auto; padding: 1.5rem 1.25rem 3rem }
  .banner {
    display: flex; align-items: center; gap: .6rem;
    padding: .8rem 1rem; border-radius: 12px; font-weight: 600;
    background: rgba(26,156,91,.12); color: #157a48;
  }
  .banner.down { background: rgba(214,69,69,.12); color: #b23434 }
  @media (prefers-color-scheme: dark) {
    .banner { color: #4ec98b } .banner.down { color: #ef6b6b }
  }
  .banner .dot { width: .65rem; height: .65rem; border-radius: 50%; flex: none;
    background: currentcolor }
  h1 { font-size: 1rem; margin: 2rem 0 1rem; opacity: .65; font-weight: 600 }
  .component {
    padding: 1.1rem 0; border-top: 1px solid rgba(0,0,0,.08);
  }
  @media (prefers-color-scheme: dark) { .component { border-color: rgba(255,255,255,.1) } }
  .component header { display: flex; align-items: baseline; gap: .75rem }
  .component h2 { margin: 0; font-size: 1rem; font-weight: 600; flex: 1 }
  .state { font-size: .85rem }
  .strip {
    display: flex; gap: 2px; margin-top: .8rem;
  }
  .bar { flex: 1; height: 26px; border-radius: 2px; min-width: 0 }
  .bar.no-data { background: #d8dcd8 !important }
  @media (prefers-color-scheme: dark) { .bar.no-data { background: #343a36 !important } }
  .component footer {
    display: flex; justify-content: space-between; margin-top: .4rem;
    font-size: .72rem; opacity: .5;
  }
  .uptime { margin: .55rem 0 0; font-size: .8rem; opacity: .75 }
  footer.page {
    margin-top: 2rem; padding-top: 1rem; border-top: 1px solid rgba(0,0,0,.08);
    font-size: .8rem; opacity: .55; display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
  }
  @media (prefers-color-scheme: dark) { footer.page { border-color: rgba(255,255,255,.1) } }
  a { color: inherit }
</style>
</head>
<body>
<main>
  <div class="banner${overall ? "" : " down"}"><span class="dot"></span>Replyra.AI — ${overall ? labels.allOk : labels.notOk}</div>
  <h1>${labels.title}</h1>
  ${(["web", "api", "db", "widget"] as ComponentKey[]).map(componentRow).join("\n")}
  <footer class="page">
    <span>${labels.updated} ${time} (${labels.tz})</span>
    <span>${labels.refresh}</span>
    <a href="/">replyra.ai</a>
  </footer>
</main>
</body>
</html>`
}

export async function GET(request: Request) {
  // Живые проверки и журнал читаются параллельно: журнал может писать API
  // на другом хосте, ждать его до того, как проверили живость, не нужно.
  const [report, history] = await Promise.all([runLiveChecks(), loadHistory()])

  // Машинный вариант — для внешних мониторов аптайма.
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json(
      { status: report.status, ts: report.ts, checks: report.checks, history },
      {
        headers: { "cache-control": "no-store" },
        status: report.status === "ok" ? 200 : 503,
      },
    )
  }

  return new Response(render(report, history, LABELS[pickLocale(request)]), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      // Странице не нужен ни один внешний ресурс: стили инлайновые, скриптов нет
      // (обновление — meta refresh, отчёт — мёртвый JSON для чтения человеком).
      // Всё, кроме стилей, запрещено наглухо.
      "content-security-policy": [
        "default-src 'none'",
        "style-src 'unsafe-inline'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin",
    },
  })
}
