import {
  NO_KNOWLEDGE_DIRECTIVE,
  buildAgent,
  buildKnowledgeContext,
  composeSystemPrompt,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { stripMarkdown } from "@replyra/shared"
import { and, desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { createDailyLimiter } from "../../lib/daily-limiter"
import { allowDaily, dailyCapForQuota } from "../../lib/redis-limiter"
import { readReplyStream } from "../../lib/reply-stream"
import { activateAgentOnChannelConnect, getAgent } from "../../services/agents"
import { persistMessage } from "../../services/chat"
import { syncLeadIfNew } from "../../services/crm-sync"
import { reportHandledError } from "../../services/ops"
import { checkChannelLimit } from "../../services/plan-limits"
import { checkQuota, getWorkspaceModel } from "../../services/quota"
import {
  createWidget,
  deleteWidget,
  getWidgetByKey,
  listWidgetHistory,
  listWidgets,
  originAllowed,
  parseAllowedOrigins,
  updateWidget,
} from "../../services/widget"
import { requireUserWorkspace } from "../../services/workspace"
import { isOwnerBanned } from "../../services/workspace-ban"
import { authPlugin } from "../auth/plugin"
import { widgetScript } from "./embed"

const API_PUBLIC_URL = process.env.API_PUBLIC_URL ?? "http://localhost:3002"

/**
 * A stranger's browser can call these routes, so they carry their own limits
 * rather than borrowing a session's. Per-visitor caps the obvious abuse; the
 * global one is the backstop that keeps a single hostile site from spending
 * the whole platform's model budget in an afternoon. The owner's own monthly
 * quota is checked on top of both.
 */
const visitorLimiter = createDailyLimiter({ perKey: 60, global: 5000 })

function visitorKey(request: Request, sessionId: string): string {
  // Rightmost XFF entry: the left end is client-supplied and forgeable.
  const chain = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
  const ip = chain[chain.length - 1] ?? request.headers.get("x-real-ip") ?? "unknown"
  return `${ip}:${sessionId.slice(0, 24)}`
}

// CORS для публичной пары маршрутов ставит глобальный плагин: он пропускает
// /widget/* с ЛЮБОГО origin, потому что виджет по определению живёт на чужом
// сайте. Раньше заголовки дублировались — плагин ставил свои, модуль свои, и
// значение склеивалось в «https://shop.uz, https://shop.uz». Такой заголовок
// браузер отвергает целиком, то есть попытка починить CORS вручную ломала
// ровно то, что чинила. Решение о доступе принимает originAllowed ниже.

const GREETING_FALLBACK = {
  ru: "Здравствуйте! Чем могу помочь?",
  uz: "Assalomu alaykum! Qanday yordam bera olaman?",
  en: "Hello! How can I help?",
} as const

/**
 * Что видит ПОСЕТИТЕЛЬ сайта, когда ответить нельзя.
 *
 * Раньше любой отказ сервера скрипт показывал одним значком «⚠»: у владельца
 * закончились сообщения — посетитель видел «⚠», агент на паузе — «⚠», слишком
 * частые сообщения — снова «⚠». Человек на сайте магазина не понимал, что
 * произошло, и уходил. На странице цен при этом обещано прямо обратное:
 * «Лимит закончился — агент вежливо передаст диалог вам».
 */
const WIDGET_ERRORS = {
  ru: {
    quota: "Извините, сейчас я не могу ответить. Оставьте сообщение — вам ответит менеджер.",
    busy: "Слишком много сообщений подряд. Подождите немного и напишите снова.",
    paused: "Сейчас с вами общается менеджер — он скоро ответит.",
    generic: "Не получилось отправить сообщение. Попробуйте ещё раз через минуту.",
  },
  uz: {
    quota: "Kechirasiz, hozir javob bera olmayman. Xabar qoldiring — menejer javob beradi.",
    busy: "Juda koʻp xabar yubordingiz. Biroz kuting va yana yozing.",
    paused: "Hozir siz bilan menejer suhbatlashmoqda — u tez orada javob beradi.",
    generic: "Xabar yuborilmadi. Bir daqiqadan soʻng yana urinib koʻring.",
  },
  en: {
    quota: "Sorry, I can't reply right now. Leave a message and a manager will get back to you.",
    busy: "Too many messages at once. Please wait a moment and try again.",
    paused: "A manager is handling this chat — they will reply shortly.",
    generic: "Could not send the message. Please try again in a minute.",
  },
} as const

/**
 * Имена кнопок и поля для экранного диктора — на языке агента, как и тексты
 * отказов. Раньше они были зашиты в скрипт по-английски: на русском и
 * узбекском сайте диктор читал «Chat» и «Close», у поля ввода имени не было
 * вовсе (только placeholder), а кнопка отправки называлась глифом «➤».
 */
const WIDGET_LABELS = {
  ru: { open: "Открыть чат", close: "Закрыть чат", input: "Сообщение", send: "Отправить" },
  uz: { open: "Chatni ochish", close: "Chatni yopish", input: "Xabar", send: "Yuborish" },
  en: { open: "Open chat", close: "Close chat", input: "Message", send: "Send" },
} as const

/**
 * Цвет виджета: только #rrggbb. Значение подставляется в стили виджета на
 * сайте клиента, и раньше туда уходила любая строка — «red;}…» ломала бы
 * вёрстку чужой страницы.
 */
const accentSchema = t.String({ pattern: "^#[0-9a-fA-F]{6}$" })
/** Цвет новых виджетов — основной цвет «Мессенджера» (раньше золото прежнего дизайна). */
const DEFAULT_ACCENT = "#121613"

/**
 * Проверка поля «Разрешённые домены» перед записью. Мусор больше нельзя
 * сохранить: «мой магазин пекарня» проходил PATCH с ответом 200, предупреждение
 * о пустом списке в кабинете пропадало, а виджет при этом оставался открыт
 * любому сайту. Ответ перечисляет записи ровно как их ввёл владелец — чтобы
 * кабинет показал, что именно исправить.
 *
 * Сохраняем записи без пустых кусков: «,,» — это пустой список, и кабинет
 * должен честно показать про него предупреждение.
 */
function checkOrigins(
  raw: string | undefined,
): { ok: true; value: string | undefined } | { ok: false; invalid: string[] } {
  if (raw === undefined) return { ok: true, value: undefined }
  const { entries, invalid } = parseAllowedOrigins(raw)
  if (invalid.length > 0) return { ok: false, invalid }
  return { ok: true, value: entries.join(", ") }
}

export const widgetModule = new Elysia({ prefix: "/widget", tags: ["widget"] })
  /* ── Public: the script the customer pastes ─────────────────── */
  .get(
    "/embed.js",
    ({ set }) => {
      set.headers["content-type"] = "application/javascript; charset=utf-8"
      // Short cache: the script rarely changes, but a stale copy on a
      // customer's CDN would be very hard for them to flush.
      set.headers["cache-control"] = "public, max-age=600"
      set.headers["access-control-allow-origin"] = "*"
      return widgetScript(API_PUBLIC_URL)
    },
    { detail: { summary: "Embeddable widget script", tags: ["widget"] } },
  )

  /* ── Public: appearance ─────────────────────────────────────── */
  .get("/:key/config", async ({ params, request, set }) => {
    const w = await getWidgetByKey(params.key)
    if (!w || w.status !== "active") {
      set.status = 404
      return { error: "widget_not_found" }
    }
    if (!originAllowed(w, request.headers.get("origin"))) {
      set.status = 403
      return { error: "origin_not_allowed" }
    }
    const agent = await getAgent(w.workspaceId, w.agentId)
    const lang = (agent?.language ?? "uz") as keyof typeof GREETING_FALLBACK
    const ui = Object.hasOwn(WIDGET_LABELS, lang) ? lang : "en"
    return {
      title: w.title || agent?.name || "Replyra",
      accentColor: w.accentColor,
      greeting: w.greeting || GREETING_FALLBACK[lang] || GREETING_FALLBACK.en,
      inputPlaceholder:
        lang === "ru" ? "Напишите сообщение…" : lang === "en" ? "Type a message…" : "Xabar yozing…",
      // Тексты отказов приезжают вместе с конфигом: скрипт виджета живёт на
      // чужом сайте и не имеет доступа к нашим локалям, а посетителю магазина
      // нужна фраза на его языке, а не код ошибки.
      errors: WIDGET_ERRORS[lang] ?? WIDGET_ERRORS.en,
      labels: WIDGET_LABELS[ui],
      // Язык окна — для атрибута lang: у страницы магазина он может быть
      // другим, и диктор читал бы узбекские подписи русским голосом.
      lang: ui,
    }
  })

  /* ── Public: the visitor's own transcript ───────────────────── */
  // Скрипт спрашивает её после загрузки страницы, если посетитель уже писал
  // этому виджету, — чтобы переписка пережила F5 и переход по сайту.
  // sessionId знает только браузер посетителя (localStorage): тот же ключ уже
  // продолжает разговор с ботом, новых прав он не даёт. Ворота те же, что у
  // /config: удалённый или выключенный виджет и чужой сайт не получают ничего.
  .get(
    "/:key/history",
    async ({ params, query, request, set }) => {
      const w = await getWidgetByKey(params.key)
      if (!w || w.status !== "active") {
        set.status = 404
        return { error: "widget_not_found" }
      }
      if (!originAllowed(w, request.headers.get("origin"))) {
        set.status = 403
        return { error: "origin_not_allowed" }
      }
      // Забаненный воркспейс заморожен: переписку не отдаём, молча — так же,
      // как POST /message не отвечает ничего.
      if (await isOwnerBanned(w.workspaceId)) return { messages: [] }
      return { messages: await listWidgetHistory(w, query.sessionId) }
    },
    {
      params: t.Object({ key: t.String() }),
      query: t.Object({ sessionId: t.String({ minLength: 4, maxLength: 64 }) }),
    },
  )

  /* ── Public: one visitor message → streamed answer ──────────── */
  .post(
    "/:key/message",
    async ({ params, body, request, set }) => {
      const origin = request.headers.get("origin")
      const fail = (status: number, error: string) => {
        set.status = status
        return { error }
      }

      const w = await getWidgetByKey(params.key)
      if (!w || w.status !== "active") return fail(404, "widget_not_found")
      if (!originAllowed(w, origin)) return fail(403, "origin_not_allowed")
      if (!visitorLimiter.allowKey(visitorKey(request, body.sessionId)))
        return fail(429, "too_many_messages")
      if (!visitorLimiter.allowGlobal()) return fail(429, "busy")

      const agent = await getAgent(w.workspaceId, w.agentId)
      if (!agent) return fail(404, "agent_not_found")
      // Пауза должна останавливать ВСЕ каналы, включая чат на сайте: иначе
      // «Приостановить» выключает бота, но виджет продолжает отвечать и жечь
      // квоту владельца.
      if (agent.status === "paused") return fail(409, "agent_paused")

      // Бан — раньше квоты, и намеренно не через fail(): у квоты есть свой
      // вежливый ответ покупателю, а забаненный воркспейс обязан молчать.
      // Решение владельца платформы не выносится наружу, поэтому 204 без
      // тела: виджет ничего не показывает, для покупателя это выглядит как
      // «бизнес не отвечает».
      if (await isOwnerBanned(w.workspaceId)) {
        set.status = 204
        return
      }

      // The owner's plan is what pays for this, so it gates the widget exactly
      // as it gates every other channel.
      const quota = await checkQuota(w.workspaceId)
      if (!quota.allowed) return fail(402, "quota_exceeded")

      // Суточный потолок на виджет — единственная защита, которая здесь
      // работает, и вот почему остальные не работают.
      //
      // Лимит по посетителю ключуется парой «IP + sessionId», а sessionId
      // приходит ИЗ ТЕЛА запроса. Проверено 31.07.2026: с одним sessionId
      // блокировка срабатывает, с новым на каждом запросе — не срабатывает
      // никогда. Ключ виджета публичный (он лежит в коде вставки на сайте
      // клиента), так что посторонний выжигал МЕСЯЧНУЮ квоту магазина за
      // минуты, после чего настоящие покупатели получали «сейчас не могу
      // ответить» до конца месяца.
      //
      // Убрать sessionId из ключа и оставить IP нельзя: пока нет домена,
      // виджет ходит через прокси Vercel (API_PUBLIC_URL), и у ВСЕХ
      // посетителей один исходящий адрес — лимит по IP наказал бы всех
      // разом. Когда домен купят и прокси уйдёт, к этому потолку можно будет
      // добавить честный лимит по IP.
      //
      // Потолок считается от тарифа и живёт в Redis: счётчик в памяти
      // обнулялся на каждом деплое и не существовал бы для второго экземпляра.
      if (!(await allowDaily(`wg:${params.key}`, dailyCapForQuota(quota.quota))))
        return fail(429, "too_many_messages")

      // One conversation per visitor session, so the owner reads a coherent
      // thread in the inbox instead of a pile of one-line chats.
      const [existing] = await db
        .select()
        .from(schema.conversations)
        .where(
          and(
            eq(schema.conversations.workspaceId, w.workspaceId),
            eq(schema.conversations.agentId, w.agentId),
            eq(schema.conversations.channel, "widget"),
            eq(schema.conversations.externalChatId, body.sessionId),
          ),
        )
        .limit(1)
      const conversation =
        existing ??
        (
          await db
            .insert(schema.conversations)
            .values({
              workspaceId: w.workspaceId,
              agentId: w.agentId,
              channel: "widget",
              externalChatId: body.sessionId,
            })
            .returning()
        )[0]

      const text = body.text.slice(0, 2000)
      await persistMessage(conversation.id, "user", [{ type: "text", text }])
      void syncLeadIfNew(conversation, text).catch(() => {})

      // Оператор забрал диалог себе — «Взять на себя» в кабинете или нода
      // handoff в сценарии. Три канала из четырёх это уважают, а виджет не
      // проверял статус вовсе: человек пишет клиенту сам, и одновременно ему
      // отвечает агент. Хуже, чем молчание: клиент получает два разных ответа
      // на один вопрос. Сообщение сохраняем — оператор должен его увидеть.
      if (conversation.status === "handoff") {
        set.status = 202
        return { handoff: true }
      }

      // Prior turns, so the visitor can say "and how much is delivery?".
      const history = await db
        .select()
        .from(schema.messages)
        .where(eq(schema.messages.conversationId, conversation.id))
        // Последние 20, а не первые: ORDER BY asc + LIMIT отдаёт САМЫЕ СТАРЫЕ
        // сообщения, и после десяти реплик свежий вопрос посетителя вообще не
        // попадал в контекст — агент отвечал по началу разговора и заново
        // спрашивал то, на что ему уже ответили. Во всех остальных каналах
        // сделано наоборот (см. telegram-conversation.ts).
        .orderBy(desc(schema.messages.createdAt))
        .limit(20)
      // Развернуть обратно в хронологический порядок: модель читает диалог
      // сверху вниз, а мы взяли последние двадцать «с конца».
      history.reverse()

      const [kb] = await db
        .select({ id: schema.knowledgeSources.id })
        .from(schema.knowledgeSources)
        .where(
          and(
            eq(schema.knowledgeSources.workspaceId, w.workspaceId),
            eq(schema.knowledgeSources.status, "ready"),
          ),
        )
        .limit(1)

      const model = await getWorkspaceModel(w.workspaceId)
      // Контекст ищем сами, не надеясь на tool-call: на слабых моделях
      // (free/start) агент просто не звал searchKnowledge и отвечал
      // «уточните у нас» при том, что ответ лежал в документе.
      // Сбой поиска по базе знаний не должен стоить клиенту ответа. Внутри —
      // обращение к эмбеддинг-модели через шлюз: любой 429, 5xx или таймаут
      // валил задачу целиком, и сообщение оставалось без ответа вообще.
      // Правильная деградация — ответить без базы знаний, а не промолчать.
      const knowledgeContext = kb
        ? await buildKnowledgeContext({ workspaceId: w.workspaceId, query: text }).catch(
            (error) => {
              // Отвечаем без базы, но не молча: иначе бот вдруг «уточняет»
              // то, что лежит в прайсе, и причину не найти.
              reportHandledError({ route: "widget knowledge", error })
              return NO_KNOWLEDGE_DIRECTIVE
            },
          )
        : NO_KNOWLEDGE_DIRECTIVE
      const result = await buildAgent({
        model,
        systemPrompt: composeSystemPrompt({
          ownPrompt: agent.systemPrompt,
          name: agent.name,
          language: agent.language,
          extraRules: "Faqat bilimlar bazasidagi maʼlumotga tayaning.",
          customerMessage: text,
        }),
        temperature: agent.temperature / 100,
        workspaceId: w.workspaceId,
        agentId: w.agentId,
        ragEnabled: Boolean(kb),
        knowledgeContext,
      }).stream({
        messages: history.map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: textFromParts(m.partsJson),
        })),
        abortSignal: request.signal,
      })

      const encoder = new TextEncoder()
      const stream = new ReadableStream({
        async start(controller) {
          const { full, failure } = await readReplyStream(result.fullStream, (delta) =>
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`)),
          )
          if (failure !== null) {
            reportHandledError({
              route: "POST /widget/:key/message",
              error: failure,
              signal: request.signal,
            })
            // Посетителю сайта магазина — фраза на его языке, а не код.
            // Скрипт виджета печатает ev.error как есть, поэтому в чате
            // появлялась строка «generation_failed»: человек видел ошибку
            // разработчика в переписке с продавцом.
            const lang = (agent?.language ?? "uz") as keyof typeof WIDGET_ERRORS
            const errors = WIDGET_ERRORS[lang] ?? WIDGET_ERRORS.en
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ error: errors.generic })}\n\n`),
            )
          }
          // Persist AFTER the stream so the transcript matches what was shown,
          // and record usage so widget traffic counts against the plan like
          // every other channel.
          if (full) {
            const usage = await Promise.resolve(result.usage).catch(() => null)
            await persistMessage(
              conversation.id,
              "assistant",
              // В переписке кабинета владелец должен видеть то же, что клиент.
              [{ type: "text", text: stripMarkdown(full) }],
              {
                tokensIn: usage?.inputTokens ?? 0,
                tokensOut: usage?.outputTokens ?? 0,
              },
            ).catch(() => {})
            await db
              .insert(schema.usageEvents)
              .values({ workspaceId: w.workspaceId, kind: "message", qty: 1 })
              .catch(() => {})
          }
          controller.close()
        },
      })

      return new Response(stream, {
        headers: {
          // Плагин CORS не трогает «сырой» Response, поэтому здесь заголовок
          // ставим сами — и ровно один раз: именно дублирование с плагином
          // склеивало значение в «origin, origin» и блокировало ответ.
          "access-control-allow-origin": origin ?? "*",
          vary: "Origin",
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      })
    },
    {
      params: t.Object({ key: t.String() }),
      body: t.Object({
        sessionId: t.String({ minLength: 4, maxLength: 64 }),
        text: t.String({ minLength: 1, maxLength: 2000 }),
      }),
    },
  )

/**
 * Owner-facing CRUD lives on its own prefix.
 *
 * `/widget/:key/...` is public and keyed by the widget's public key, while
 * these are session-scoped and keyed by row id. Sharing one prefix made the
 * two dynamic segments collide — every generated client then demanded both an
 * `id` and a `key` for a single call.
 */
export const widgetAdminModule = new Elysia({ prefix: "/widgets", tags: ["widget"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const widgets = (await listWidgets(ws.id)).map((w) => ({
        ...w,
        // Список, сохранённый до проверки на записи, мог остаться с мусором, и
        // такой виджет теперь закрыт (originAllowed). Кабинет подсвечивает
        // эти записи сразу, а не ждёт, пока владелец заметит молчащий чат.
        invalidOrigins: parseAllowedOrigins(w.allowedOrigins).invalid,
      }))
      return { widgets, embedUrl: `${API_PUBLIC_URL}/widget/embed.js` }
    },
    { auth: true },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const origins = checkOrigins(body.allowedOrigins)
      if (!origins.ok) {
        set.status = 400
        return { error: "invalid_origins", invalid: origins.invalid }
      }
      const agent = await getAgent(ws.id, body.agentId)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      // Виджет не тратит слот канала (лендинг обещает «Telegram и чат на
      // сайте» вместе), но и не безлимитен: один виджет на агента, а число
      // агентов уже ограничено тарифом. checkChannelLimit остаётся ради
      // семейного правила allowedChannels.
      const limit = await checkChannelLimit(ws.id, "widget")
      if (!limit.allowed) {
        set.status = 402
        return { error: "channel_limit_reached", used: limit.used, limit: limit.limit }
      }
      const [existing] = await db
        .select({ id: schema.widgets.id })
        .from(schema.widgets)
        .where(and(eq(schema.widgets.workspaceId, ws.id), eq(schema.widgets.agentId, body.agentId)))
        .limit(1)
      if (existing) {
        set.status = 409
        return { error: "widget_already_exists" }
      }
      // Канал подключён — агент перестаёт быть черновиком.
      await activateAgentOnChannelConnect(ws.id, body.agentId)
      set.status = 201
      return createWidget(ws.id, body.agentId, {
        title: body.title ?? "",
        greeting: body.greeting ?? "",
        allowedOrigins: origins.value ?? "",
        accentColor: body.accentColor ?? DEFAULT_ACCENT,
      })
    },
    {
      auth: true,
      body: t.Object({
        agentId: t.String(),
        title: t.Optional(t.String()),
        greeting: t.Optional(t.String()),
        allowedOrigins: t.Optional(t.String()),
        accentColor: t.Optional(accentSchema),
      }),
    },
  )
  .patch(
    "/:id",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const origins = checkOrigins(body.allowedOrigins)
      if (!origins.ok) {
        set.status = 400
        return { error: "invalid_origins", invalid: origins.invalid }
      }
      // Цвет виджета сохраняется своим PATCH без поля доменов — тогда список
      // не трогаем вовсе, а не пишем в него undefined.
      const patch = origins.value === undefined ? body : { ...body, allowedOrigins: origins.value }
      const row = await updateWidget(ws.id, params.id, patch)
      if (!row) {
        set.status = 404
        return { error: "widget_not_found" }
      }
      return row
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({
        title: t.Optional(t.String()),
        greeting: t.Optional(t.String()),
        allowedOrigins: t.Optional(t.String()),
        accentColor: t.Optional(accentSchema),
        status: t.Optional(t.Union([t.Literal("active"), t.Literal("paused")])),
      }),
    },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      await deleteWidget(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

function textFromParts(partsJson: string): string {
  try {
    const parts = JSON.parse(partsJson) as Array<{ type: string; text?: string }>
    return parts
      .filter((p) => p.type === "text")
      .map((p) => p.text ?? "")
      .join("")
  } catch {
    return partsJson
  }
}
