import net from "node:net"
import { eq, sql } from "drizzle-orm"
// Относительные пути: scripts/ не входит ни в один workspace (см. seed-demo.ts).
import { db, schema } from "../packages/db/src/index"
import { closeQueues, getQueue } from "../packages/queues/src/index"
import { QUEUE } from "../packages/queues/src/names"
import { decryptSecret } from "../packages/shared/src/crypto"

/**
 * Диагностика: работает ли каждая интеграция ДО внешнего сервиса.
 *
 * Смысл в том, чтобы не путать «код готов» с «канал отвечает клиенту».
 * Вебхуки намеренно fail closed, поэтому снаружи не отличить «ключ не задан»
 * от «ключ неверный» — проверять надо оттуда, где лежат секреты. Скрипт
 * читает конфиг и БД и дёргает внешние API ТОЛЬКО на чтение (getMe,
 * getWebhookInfo, debug_token, GET assistant, profile) — ничего не создаёт,
 * не меняет и не отправляет.
 *
 * Секреты не печатаются: только «задан/не задан», префикс test_ и хосты.
 *
 * Запуск в проде:
 *   docker compose --env-file .env.prod -f deploy/docker-compose.prod.yml \
 *     run --rm api sh -c "cd /app && bun run scripts/check-integrations.ts"
 */

type Verdict = "ok" | "warn" | "fail" | "skip"
const ICON: Record<Verdict, string> = { ok: "✅", warn: "⚠️ ", fail: "❌", skip: "· " }
const rows: Array<{ area: string; name: string; verdict: Verdict; detail: string }> = []
function add(area: string, name: string, verdict: Verdict, detail: string) {
  rows.push({ area, name, verdict, detail })
}

const env = (k: string) => {
  const v = (process.env[k] ?? "").trim().replace(/^["']|["']$/g, "")
  return v.length > 0 ? v : null
}
/** Значение задано, но выглядит как плейсхолдер из .env.example. */
const isPlaceholder = (v: string | null) =>
  v !== null && /^(test_|your_|changeme|placeholder|xxx)/i.test(v)

async function timed<T>(fn: () => Promise<T>, ms = 12_000): Promise<T> {
  return await Promise.race([
    fn(),
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ])
}
const err = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 90)

/* ── 1. Инфраструктура ─────────────────────────────────────────── */

try {
  await db.execute(sql`select 1`)
  add("Инфра", "Postgres", "ok", "select 1 прошёл")
} catch (e) {
  add("Инфра", "Postgres", "fail", err(e))
}

try {
  // Счётчики BullMQ разом доказывают, что Redis жив, и показывают затор.
  const counts = await timed(() => getQueue(QUEUE.telegramInbound).getJobCounts())
  const stuck = (counts.failed ?? 0) + (counts.delayed ?? 0)
  add(
    "Инфра",
    "Redis / BullMQ",
    (counts.failed ?? 0) > 0 ? "warn" : "ok",
    `telegram-inbound: waiting=${counts.waiting ?? 0} active=${counts.active ?? 0} failed=${counts.failed ?? 0} delayed=${counts.delayed ?? 0}${stuck ? "" : ""}`,
  )
} catch (e) {
  add("Инфра", "Redis / BullMQ", "fail", err(e))
}

const apiPublic = env("API_PUBLIC_URL")
const apiPublicHttps = Boolean(apiPublic && /^https:\/\//.test(apiPublic))
// localhost без https — норма для дева (реальный setWebhook делает прод с его
// https-адресом). Ложная тревога сбивала с толку: здесь оцениваем именно
// «сломано или обещано, но не работает», а дев-схема таковой не является.
const apiPublicLocalhost = Boolean(apiPublic && /^http:\/\/localhost/.test(apiPublic))
add(
  "Инфра",
  "API_PUBLIC_URL",
  apiPublicHttps || apiPublicLocalhost ? (apiPublicHttps ? "ok" : "warn") : "fail",
  apiPublic
    ? `${apiPublic}${apiPublicHttps ? "" : apiPublicLocalhost ? " — дев: https появится только на проде" : " — Telegram требует https, setWebhook не пройдёт"}`
    : "не задан — setWebhook невозможен, Telegram молчит",
)
add(
  "Инфра",
  "COOKIE_DOMAIN",
  env("COOKIE_DOMAIN") ? "ok" : "warn",
  env("COOKIE_DOMAIN") ?? "не задан (временная схема через /backend-прокси)",
)
add(
  "Инфра",
  "Sentry",
  env("SENTRY_DSN") ? "ok" : "warn",
  env("SENTRY_DSN") ? "DSN задан" : "DSN не задан — ошибки прода никуда не летят",
)

/* ── 2. AI Gateway ─────────────────────────────────────────────── */

const gwKey = env("AI_GATEWAY_API_KEY")
if (!gwKey) {
  add("AI", "AI Gateway", "fail", "AI_GATEWAY_API_KEY не задан — агент не сможет ответить вообще")
} else {
  try {
    const res = await timed(() =>
      fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${gwKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-3-flash",
          messages: [{ role: "user", content: "ping" }],
          max_tokens: 16,
        }),
      }),
    )
    add("AI", "AI Gateway", res.ok ? "ok" : "fail", `HTTP ${res.status} (модель тарифа pro)`)
  } catch (e) {
    add("AI", "AI Gateway", "fail", err(e))
  }
}

/* ── 3. База знаний / RAG ──────────────────────────────────────── */

try {
  const sources = await db
    .select({ status: schema.knowledgeSources.status })
    .from(schema.knowledgeSources)
  const ready = sources.filter((s) => s.status === "ready").length
  add(
    "Продукт",
    "База знаний",
    sources.length === 0 ? "warn" : "ok",
    `источников: ${sources.length}, из них ready: ${ready}`,
  )

  const demoWs = env("DEMO_WORKSPACE_ID")
  if (!demoWs) {
    add(
      "Продукт",
      "Демо на лендинге",
      "warn",
      "DEMO_WORKSPACE_ID не задан — блок «Спросите сами» скрыт",
    )
  } else {
    const demoReady = await db
      .select({ id: schema.knowledgeSources.id })
      .from(schema.knowledgeSources)
      .where(eq(schema.knowledgeSources.workspaceId, demoWs))
      .limit(50)
    add(
      "Продукт",
      "Демо на лендинге",
      demoReady.length > 0 ? "ok" : "fail",
      demoReady.length > 0
        ? `источников в демо-воркспейсе: ${demoReady.length}`
        : "воркспейс задан, но пуст → /demo/ask отдаёт 503, блок скрыт (нужен scripts/seed-demo.ts)",
    )
  }
} catch (e) {
  add("Продукт", "База знаний", "fail", err(e))
}

/*
 * Агент в эфире без базы знаний.
 *
 * Проверено экспериментом 31.07: виджет подключён к агенту с нулём источников,
 * вопрос «работаете в воскресенье?» — ответ «работаем ежедневно, без выходных,
 * с 10:00 до 20:00». Всё выдумано. Подключение канала переводит агента из
 * черновика в активные (activateAgentOnChannelConnect), наличие знаний при
 * этом не проверяется, а чеклист на панели советует, но не мешает пропустить
 * шаг. Клиент получает бота, который уверенно врёт про его собственный магазин
 * — ровно то, чего лендинг обещает не делать.
 *
 * Это не поломка интеграции, поэтому строка живёт в «Продукте», но увидеть её
 * важнее половины остального вывода.
 */
try {
  const channelTables = [
    schema.widgets,
    schema.telegramBots,
    schema.telegramAccounts,
    schema.instagramAccounts,
    schema.whatsappAccounts,
  ] as const
  const withChannel = new Set<string>()
  for (const table of channelTables) {
    const rows = (await db.select().from(table)) as Array<{ workspaceId?: string }>
    for (const row of rows) if (row.workspaceId) withChannel.add(row.workspaceId)
  }
  const withKnowledge = new Set(
    (
      await db
        .select({ workspaceId: schema.knowledgeSources.workspaceId })
        .from(schema.knowledgeSources)
        .where(eq(schema.knowledgeSources.status, "ready"))
    ).map((r) => r.workspaceId),
  )
  const blind = [...withChannel].filter((id) => !withKnowledge.has(id))
  add(
    "Продукт",
    "Агенты в эфире без знаний",
    blind.length === 0 ? "ok" : "fail",
    blind.length === 0
      ? "нет: у каждого воркспейса с подключённым каналом есть база знаний"
      : `воркспейсов: ${blind.length} — канал подключён, знаний нет, агент будет выдумывать ответы`,
  )
} catch (e) {
  add("Продукт", "Агенты в эфире без знаний", "fail", err(e))
}

/* ── 4. Telegram ───────────────────────────────────────────────── */

try {
  const bots = await db.select().from(schema.telegramBots)
  if (bots.length === 0) {
    add("Канал", "Telegram", "warn", "ни одного подключённого бота в базе")
  }
  for (const bot of bots) {
    let token: string
    try {
      token = decryptSecret(bot.botTokenEncrypted)
    } catch (e) {
      add(
        "Канал",
        `Telegram ${bot.botUsername ?? bot.id.slice(0, 8)}`,
        "fail",
        `токен не расшифровывается (ENCRYPTION_KEY сменился?): ${err(e)}`,
      )
      continue
    }
    try {
      const me = (await (
        await timed(() => fetch(`https://api.telegram.org/bot${token}/getMe`))
      ).json()) as {
        ok: boolean
        result?: { username?: string }
        description?: string
      }
      if (!me.ok) {
        add(
          "Канал",
          `Telegram ${bot.botUsername ?? bot.id.slice(0, 8)}`,
          "fail",
          `getMe: ${me.description ?? "отклонён"}`,
        )
        continue
      }
      const wh = (await (
        await timed(() => fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`))
      ).json()) as {
        result?: {
          url?: string
          pending_update_count?: number
          last_error_message?: string
          last_error_date?: number
        }
      }
      const w = wh.result ?? {}
      const hasUrl = Boolean(w.url)
      const detail = [
        `@${me.result?.username ?? "?"}`,
        hasUrl ? `webhook: ${w.url}` : "webhook НЕ зарегистрирован — сообщения не приходят",
        `в очереди у Telegram: ${w.pending_update_count ?? 0}`,
        w.last_error_message ? `последняя ошибка: ${w.last_error_message}` : "",
      ]
        .filter(Boolean)
        .join(" | ")
      add(
        "Канал",
        `Telegram ${bot.botUsername ?? bot.id.slice(0, 8)}`,
        !hasUrl || w.last_error_message ? "fail" : "ok",
        detail,
      )
    } catch (e) {
      add("Канал", `Telegram ${bot.botUsername ?? bot.id.slice(0, 8)}`, "fail", err(e))
    }
  }
} catch (e) {
  add("Канал", "Telegram", "fail", err(e))
}

/* ── 4b. Telegram: личные аккаунты (MTProto) ───────────────────── */

/*
 * Этой секции не было вовсе, и дыру было не видно именно поэтому: в выводе
 * скрипта строки нет — значит и вопроса не возникает. А интеграция особая.
 *
 * Во-первых, сессию держит ВОРКЕР, а надпись «настроено/не настроено» рисует
 * API по тем же переменным. Если ключи доедут только в один контейнер, кабинет
 * покажет форму входа, а логин будет молча падать — или наоборот.
 *
 * Во-вторых, MTProto ходит НЕ по https://api.telegram.org, а сырым TCP на
 * 149.154.0.0/16:443. Это другой сетевой путь: бот может работать, а личный
 * аккаунт не подключится, если хостер режет именно эти адреса.
 */

const mtprotoId = Number(env("TELEGRAM_API_ID") ?? 0)
const mtprotoHash = env("TELEGRAM_API_HASH") ?? ""
const mtprotoOn = mtprotoId > 0 && mtprotoHash.length > 0
add(
  "Канал",
  "Telegram: личные аккаунты",
  mtprotoOn ? "ok" : "warn",
  mtprotoOn
    ? `TELEGRAM_API_ID и TELEGRAM_API_HASH заданы (api_id ${mtprotoId})`
    : "TELEGRAM_API_ID/TELEGRAM_API_HASH не заданы — кабинет покажет «не настроено», вход по номеру недоступен",
)

if (mtprotoOn) {
  /** Сырой TCP до датацентра: fetch сюда не годится, MTProto не HTTP. */
  const tcpOk = (host: string, port: number, ms = 6000) =>
    new Promise<boolean>((resolve) => {
      const socket = new net.Socket()
      const done = (v: boolean) => {
        socket.destroy()
        resolve(v)
      }
      socket.setTimeout(ms)
      socket.once("connect", () => done(true))
      socket.once("timeout", () => done(false))
      socket.once("error", () => done(false))
      socket.connect(port, host)
    })

  // Боевые DC2 и DC4: клиент сам выберет нужный по номеру телефона, но если
  // недоступны оба — недоступен и вход.
  const dcs = ["149.154.167.50", "149.154.167.51"]
  const reach = await Promise.all(dcs.map((ip) => tcpOk(ip, 443)))
  const alive = dcs.filter((_, i) => reach[i])
  add(
    "Канал",
    "Telegram: MTProto DC",
    alive.length > 0 ? "ok" : "fail",
    alive.length > 0
      ? `TCP 443 открыт: ${alive.join(", ")}`
      : `ни один датацентр недоступен (${dcs.join(", ")}) — вход по номеру не пройдёт`,
  )
}

try {
  const accounts = await db.select().from(schema.telegramAccounts)
  if (accounts.length === 0) {
    add(
      "Канал",
      "Telegram: подключённые номера",
      "warn",
      "ни одного личного аккаунта — вход по номеру ещё не делали",
    )
  }
  for (const acc of accounts) {
    // Номер маскируем: в выводе скрипта он ничем не полезнее последних цифр,
    // а сам вывод люди пересылают друг другу.
    const who = acc.tgUsername ? `@${acc.tgUsername}` : `…${acc.phone.slice(-4)}`
    let sessionOk = true
    try {
      decryptSecret(acc.sessionEncrypted)
    } catch {
      sessionOk = false
    }
    const problems = [
      !sessionOk && "сессия не расшифровывается (ENCRYPTION_KEY сменился?)",
      acc.status !== "active" && `статус: ${acc.status}`,
      acc.lastError && `последняя ошибка: ${acc.lastError}`,
    ].filter(Boolean)
    add(
      "Канал",
      `Telegram-аккаунт ${who}`,
      problems.length > 0 ? "fail" : "ok",
      problems.length > 0 ? problems.join(" | ") : "статус active, сессия читается",
    )
  }
} catch (e) {
  add("Канал", "Telegram: подключённые номера", "fail", err(e))
}

/* ── 5. Meta: Instagram + WhatsApp ─────────────────────────────── */

const fbId = env("FB_APP_ID")
const fbSecret = env("FB_APP_SECRET")
const metaVerify = env("META_VERIFY_TOKEN")
const metaConfigured = Boolean(fbId && fbSecret && metaVerify)
add(
  "Канал",
  "Meta App (общий для IG+WA)",
  metaConfigured ? "ok" : "fail",
  metaConfigured
    ? "FB_APP_ID / FB_APP_SECRET / META_VERIFY_TOKEN заданы"
    : `не настроен: ${[!fbId && "FB_APP_ID", !fbSecret && "FB_APP_SECRET", !metaVerify && "META_VERIFY_TOKEN"].filter(Boolean).join(", ")} — OAuth и вебхуки не поднимутся`,
)

// Отдельной строкой, потому что три ключа выше могут быть заданы, а кнопка
// «Подключить Instagram» всё равно не начнёт вход: Facebook Login for Business
// требует id конфигурации входа. Проверка «Meta App настроен: ✅» это скрывала.
const metaLoginCfg = env("META_LOGIN_CONFIG_ID")
add(
  "Канал",
  "Meta: конфигурация входа",
  metaLoginCfg ? "ok" : "warn",
  metaLoginCfg
    ? "META_LOGIN_CONFIG_ID задан"
    : "не задан — работает классический вход по scope; для перевода на бизнес-вход создай конфигурацию в Meta App Dashboard (Login for Business → Configurations)",
)

for (const [label, table] of [
  ["Instagram", schema.instagramAccounts],
  ["WhatsApp", schema.whatsappAccounts],
] as const) {
  try {
    const accounts = (await db.select().from(table)) as Array<Record<string, unknown>>
    if (accounts.length === 0) {
      add("Канал", label, "warn", "ни одного подключённого аккаунта")
      continue
    }
    for (const acc of accounts) {
      const encField = acc.accessTokenEncrypted as string | undefined
      if (!encField) {
        add("Канал", `${label} ${String(acc.id).slice(0, 8)}`, "fail", "в строке нет токена")
        continue
      }
      try {
        const token = decryptSecret(encField)
        // У Instagram свои токены (IGAASh…) и свой хост: graph.facebook.com
        // их отбрасывает как «Cannot parse» даже на живом подключении.
        const graphHost = label === "Instagram" ? "graph.instagram.com" : "graph.facebook.com"
        const res = await timed(() =>
          fetch(`https://${graphHost}/v21.0/me?access_token=${encodeURIComponent(token)}`),
        )
        const body = (await res.json()) as { error?: { message?: string } }
        add(
          "Канал",
          `${label} ${String(acc.id).slice(0, 8)}`,
          res.ok ? "ok" : "fail",
          res.ok ? "токен принят Graph API" : `Graph API: ${body.error?.message ?? res.status}`,
        )
      } catch (e) {
        add("Канал", `${label} ${String(acc.id).slice(0, 8)}`, "fail", err(e))
      }
    }
  } catch (e) {
    add("Канал", label, "fail", err(e))
  }
}

/* ── 6. Голос (Vapi) ───────────────────────────────────────────── */

const vapiKey = env("VAPI_API_KEY")
if (!vapiKey) {
  add("Канал", "Голос (Vapi)", "fail", "VAPI_API_KEY не задан — звонки невозможны")
} else {
  try {
    const res = await timed(() =>
      fetch("https://api.vapi.ai/assistant", { headers: { Authorization: `Bearer ${vapiKey}` } }),
    )
    add("Канал", "Голос (Vapi)", res.ok ? "ok" : "fail", `GET /assistant → HTTP ${res.status}`)
  } catch (e) {
    add("Канал", "Голос (Vapi)", "fail", err(e))
  }
}
try {
  const va = await db.select().from(schema.voiceAgents)
  const withPhone = va.filter((v) => v.vapiPhoneNumberId).length
  add(
    "Канал",
    "Голос: номера",
    va.length === 0 ? "warn" : withPhone > 0 ? "ok" : "fail",
    va.length === 0
      ? "голосовых агентов нет"
      : `агентов: ${va.length}, с номером телефона: ${withPhone}${withPhone ? "" : " — позвонить некуда"}`,
  )
} catch (e) {
  add("Канал", "Голос: номера", "fail", err(e))
}
add(
  "Канал",
  "Голос: вебхук",
  env("VAPI_WEBHOOK_SECRET") ? "ok" : "fail",
  env("VAPI_WEBHOOK_SECRET")
    ? "VAPI_WEBHOOK_SECRET задан"
    : "секрет не задан — вебхук отклоняет всё",
)

/* ── 7. Платежи ────────────────────────────────────────────────── */

// Онлайн-оплата выключена рубильником PAYMENTS_READY (решение владельца от
// 08.09.2026). Пока он выключен, отсутствие мерчант-ключей — не поломка, а
// ожидаемое состояние, и красный ❌ здесь только зашумлял бы диагностику:
// красное должно значить «сломалось то, что обещано работающим».
const paymentsReady = env("PAYMENTS_READY") === "true"
if (!paymentsReady) {
  add(
    "Оплата",
    "Онлайн-оплата",
    "skip",
    "выключена флагом PAYMENTS_READY — тариф активируется вручную; код Click/Payme на месте и включается переменной",
  )
}

for (const [label, keys] of paymentsReady
  ? ([
      ["Click", ["CLICK_SECRET_KEY", "CLICK_SERVICE_ID", "CLICK_MERCHANT_USER_ID"]],
      ["Payme", ["PAYME_KEY", "PAYME_MERCHANT_ID"]],
    ] as const)
  : ([] as const)) {
  const vals = keys.map((k) => [k, env(k)] as const)
  const missing = vals.filter(([, v]) => !v).map(([k]) => k)
  const placeholders = vals.filter(([, v]) => isPlaceholder(v)).map(([k]) => k)
  add(
    "Оплата",
    label,
    missing.length > 0 ? "fail" : placeholders.length > 0 ? "fail" : "ok",
    missing.length > 0
      ? `не заданы: ${missing.join(", ")} — оплатить нельзя`
      : placeholders.length > 0
        ? `значения тестовые (${placeholders.join(", ")}) — боевых мерчант-ключей нет, реальный платёж не пройдёт`
        : "боевые ключи заданы",
  )
}
try {
  const paid = await db.select({ id: schema.payments.id }).from(schema.payments).limit(5)
  add(
    "Оплата",
    "Проведённые платежи",
    paid.length > 0 ? "ok" : "warn",
    `строк в payments: ${paid.length}${paid.length ? "" : " — ни одного платежа ещё не было"}`,
  )
} catch (e) {
  add("Оплата", "Проведённые платежи", "fail", err(e))
}

/* ── 8. CRM ────────────────────────────────────────────────────── */

try {
  const conns = await db.select().from(schema.bitrix24Connections)
  if (conns.length === 0) add("CRM", "Bitrix24", "warn", "нет подключений")
  for (const c of conns) {
    try {
      const url = decryptSecret(c.webhookUrlEncrypted)
      const host = new URL(url).host
      const res = await timed(() => fetch(`${url.replace(/\/$/, "")}/profile.json`))
      add("CRM", `Bitrix24 ${host}`, res.ok ? "ok" : "fail", `profile → HTTP ${res.status}`)
    } catch (e) {
      add("CRM", `Bitrix24 ${c.portalUrl}`, "fail", err(e))
    }
  }
} catch (e) {
  add("CRM", "Bitrix24", "fail", err(e))
}

try {
  const conns = await db.select().from(schema.amocrmConnections)
  if (conns.length === 0) add("CRM", "amoCRM", "warn", "нет подключений")
  for (const c of conns) {
    try {
      const token = decryptSecret(c.accessTokenEncrypted)
      const res = await timed(() =>
        fetch(`https://${c.subdomain}.${c.domain}/api/v4/account`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      )
      add(
        "CRM",
        `amoCRM ${c.subdomain}.${c.domain}`,
        res.ok ? "ok" : "fail",
        `GET /api/v4/account → HTTP ${res.status}`,
      )
    } catch (e) {
      add("CRM", `amoCRM ${c.subdomain}`, "fail", err(e))
    }
  }
} catch (e) {
  add("CRM", "amoCRM", "fail", err(e))
}

/* ── 9. Виджет сайта ───────────────────────────────────────────── */

try {
  const w = await db.select({ id: schema.widgets.id }).from(schema.widgets)
  add("Канал", "Виджет сайта", w.length > 0 ? "ok" : "warn", `виджетов создано: ${w.length}`)
} catch (e) {
  add("Канал", "Виджет сайта", "fail", err(e))
}

/* ── Вывод ─────────────────────────────────────────────────────── */

// Группируем по разделу, сохраняя порядок первого появления: проверки идут не
// подряд по областям (виджет считается после CRM), и без группировки один и
// тот же заголовок печатался дважды.
const areas = [...new Set(rows.map((r) => r.area))]
for (const area of areas) {
  console.log(`\n── ${area} ${"─".repeat(Math.max(0, 60 - area.length))}`)
  for (const r of rows.filter((x) => x.area === area)) {
    console.log(`${ICON[r.verdict]} ${r.name.padEnd(34)} ${r.detail}`)
  }
}

const fails = rows.filter((r) => r.verdict === "fail").length
const warns = rows.filter((r) => r.verdict === "warn").length
console.log(
  `\nИтог: ✅ ${rows.filter((r) => r.verdict === "ok").length}   ⚠️  ${warns}   ❌ ${fails}`,
)
console.log(
  "⚠️ = не настроено/пусто (ожидаемо до запуска), ❌ = сломано или обещано, но не работает",
)

await closeQueues().catch(() => {})
process.exit(0)
