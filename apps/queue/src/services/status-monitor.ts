import { db, schema } from "@replyra/db"
import { sql } from "drizzle-orm"

/**
 * Монитор статуса: раз в минуту открывает сайт, /health API и скрипт виджета
 * тем же путём, что пользователь или владелец, и увеличивает дневные счётчики
 * ok/fail в status_daily (packages/db: schema/status.ts).
 *
 * Монитор живёт ВНЕ API намеренно: когда API лежит, никто изнутри API не
 * запишет его простой — а воркер запишет. /health, на который опирается
 * платформа, при недоступной базе отвечает 503 — это тоже провал, и он
 * попадает в dbFail, а не в apiFail.
 *
 * Данные нужны странице /status: она рисует 90-дневные полосы аптайма в стиле
 * status.anthropic.com. День без единого прогона — «данных нет»: страница
 * рисует серую полосу и не учитывает день в проценте аптайма.
 */

/** Задача обслуживания, которую ставит в расписание apps/queue: src/index.ts. */
export const STATUS_PROBE_TASK = "status-probe"

const TIMEOUT_MS = 10_000

/** Итог одного прогона — в лог воркера и для Sentry-сигнала о смене состояния. */
export type ProbeResult = {
  web: boolean
  api: boolean
  db: boolean
  widget: boolean
  failed: string[]
}

/** День по Ташкенту: UTC+5 без перехода на летнее время, ключ строки status_daily. */
export function tashkentDay(ts = Date.now()): string {
  return new Date(ts + 5 * 3600_000).toISOString().slice(0, 10)
}

async function alive(url: string, judge: (res: Response) => boolean): Promise<boolean> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "replyra-status-probe" },
    })
    return judge(res)
  } catch {
    return false
  }
}

/**
 * Один прогон: три запроса, четыре вердикта (db — изнутри того же /health).
 * Прогон никогда не бросает: провал компонента — это данные, а не авария.
 */
export async function probeComponents(): Promise<ProbeResult> {
  const webUrl = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "")
  const apiUrl = (process.env.API_URL ?? "http://localhost:3002").replace(/\/$/, "")

  // Параллельно: три независимых адреса — суммарное время прогона = самому
  // медленному, а не сумме.
  const [web, health, widget] = await Promise.all([
    alive(`${webUrl}/`, (r) => r.ok),
    // /health читаем до конца: json.db — вердикт по базе.
    fetch(`${apiUrl}/health`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "replyra-status-probe" },
    })
      .then(async (r) => {
        const body = (await r.json().catch(() => null)) as { db?: string } | null
        return { api: r.ok, db: r.ok && body?.db === "ok" }
      })
      .catch(() => ({ api: false, db: false })),
    alive(`${apiUrl}/widget/embed.js`, (r) => r.ok),
  ])

  return {
    web: web,
    api: health.api,
    db: health.db,
    widget: widget,
    failed: [
      ...(web ? [] : ["web"]),
      ...(health.api ? [] : ["api"]),
      ...(health.db ? [] : ["db"]),
      ...(widget ? [] : ["widget"]),
    ],
  }
}

/**
 * Записать итог прогона в дневной журнал. Upsert-приращение: минута ложится
 * в ту же строку дня, что и предыдущие. Никогда не бросает — по той же
 * причине, что и чистки (services/prune.ts): монитор не должен плодить
 * записи об ошибках собственными сбоями.
 */
export async function recordProbe(r: ProbeResult): Promise<void> {
  try {
    await db
      .insert(schema.statusDaily)
      .values({
        day: tashkentDay(),
        webOk: r.web ? 1 : 0,
        webFail: r.web ? 0 : 1,
        apiOk: r.api ? 1 : 0,
        apiFail: r.api ? 0 : 1,
        dbOk: r.db ? 1 : 0,
        dbFail: r.db ? 0 : 1,
        widgetOk: r.widget ? 1 : 0,
        widgetFail: r.widget ? 0 : 1,
      })
      .onConflictDoUpdate({
        target: schema.statusDaily.day,
        set: {
          webOk: sql`${schema.statusDaily.webOk} + excluded.web_ok`,
          webFail: sql`${schema.statusDaily.webFail} + excluded.web_fail`,
          apiOk: sql`${schema.statusDaily.apiOk} + excluded.api_ok`,
          apiFail: sql`${schema.statusDaily.apiFail} + excluded.api_fail`,
          dbOk: sql`${schema.statusDaily.dbOk} + excluded.db_ok`,
          dbFail: sql`${schema.statusDaily.dbFail} + excluded.db_fail`,
          widgetOk: sql`${schema.statusDaily.widgetOk} + excluded.widget_ok`,
          widgetFail: sql`${schema.statusDaily.widgetFail} + excluded.widget_fail`,
          updatedAt: new Date(),
        },
      })
  } catch (e) {
    console.error("[queue] запись аптайма не удалась:", e)
  }
}
