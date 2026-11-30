import {
  NO_KNOWLEDGE_DIRECTIVE,
  QR_COMPLAINT_RULE,
  agentWebhookTools,
  buildAgent,
  buildKnowledgeContext,
  composeSystemPrompt,
  getStockLookup,
  outOfHoursRule,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import { stripMarkdown } from "@replyra/shared"
import { type WIDGET_GREETING_FALLBACK, widgetGreeting } from "@replyra/shared/widget-greeting"
import { and, desc, eq, ne } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { createDailyLimiter } from "../../lib/daily-limiter"
import { allowDaily, dailyCapForQuota } from "../../lib/redis-limiter"
import { readReplyStream } from "../../lib/reply-stream"
import { activateAgentOnChannelConnect, getAgent } from "../../services/agents"
import { persistMessage } from "../../services/chat"
import { syncLeadIfNew } from "../../services/crm-sync"
import { reportHandledError } from "../../services/ops"
import { alertOwnerOfWebHandoff } from "../../services/owner-alert"
import { checkChannelLimit } from "../../services/plan-limits"
import { checkQuota, getWorkspaceModel } from "../../services/quota"
import {
  createAgentWidget,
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

/**
 * Что видит ПОСЕТИТЕЛЬ сайта, когда ответить нельзя.
 *
 * Раньше любой отказ сервера скрипт показывал одним значком «⚠»: у владельца
 * закончились сообщения — посетитель видел «⚠», агент на паузе — «⚠», слишком
 * частые сообщения — снова «⚠». Человек на сайте магазина не понимал, что
 * произошло, и уходил. На странице цен при этом обещано прямо обратное:
 * «Лимит закончился — агент вежливо передаст диалог вам».
 */
/*
 * Обещание «менеджер ответит» здесь было ложным дважды. Сообщение при паузе и
 * исчерпанной квоте отвергалось ДО сохранения — владелец его не видел вовсе,
 * вместе с телефоном и заказом. А ответить в чат на сайте из кабинета нельзя
 * по устройству: страница посетителя держит соединение, только пока открыта.
 * Теперь сообщение сохраняется, диалог уходит человеку («Ждут вас» и панель),
 * а посетителя просим оставить контакт — это единственный путь, которым
 * менеджер до него дотянется.
 *
 * limit и busy — разные отказы: личный суточный лимит посетителя снимается
 * только в полночь (UTC), и «подождите немного» обещало то, чего не будет;
 * busy — общий потолок платформы.
 */
const WIDGET_ERRORS = {
  ru: {
    quota: "Сейчас я не могу ответить. Оставьте телефон или Telegram — менеджер свяжется с вами.",
    busy: "Чат сейчас перегружен. Попробуйте написать позже.",
    limit: "Сегодня вы отправили слишком много сообщений. Напишите нам завтра.",
    paused:
      "Ваше сообщение передано менеджеру. Если ещё не оставили телефон или Telegram — напишите их, чтобы с вами связались.",
    generic: "Не получилось отправить сообщение. Попробуйте ещё раз через минуту.",
  },
  uz: {
    quota:
      "Hozir javob bera olmayman. Telefon raqamingiz yoki Telegramingizni qoldiring — menejer siz bilan bogʻlanadi.",
    busy: "Chat hozir band. Keyinroq yana yozib koʻring.",
    limit: "Bugun juda koʻp xabar yubordingiz. Ertaga yozing.",
    paused:
      "Xabaringiz menejerga yetkazildi. Hali qoldirmagan boʻlsangiz, telefon raqamingiz yoki Telegramingizni yozing — siz bilan bogʻlanishadi.",
    generic: "Xabar yuborilmadi. Bir daqiqadan soʻng yana urinib koʻring.",
  },
  en: {
    quota:
      "I can't reply right now. Leave your phone number or Telegram and a manager will contact you.",
    busy: "The chat is overloaded right now. Please try again later.",
    limit: "You've sent too many messages today. Please write to us tomorrow.",
    paused:
      "Your message has been passed to a manager. If you haven't yet, leave your phone number or Telegram so they can contact you.",
    generic: "Could not send the message. Please try again in a minute.",
  },
} as const

type WidgetLang = keyof typeof WIDGET_ERRORS

function widgetErrors(language: string | null | undefined) {
  return WIDGET_ERRORS[(language ?? "uz") as WidgetLang] ?? WIDGET_ERRORS.en
}

/**
 * Отдать диалог человеку, когда бот ответить не может (пауза, квота).
 *
 * Переход — условным UPDATE: пометка и заглушка в переписке появляются один
 * раз на диалог, а не на каждое следующее сообщение. Заглушка — ровно то, что
 * увидел посетитель: владелец читает в кабинете тот же разговор, что и клиент.
 */
async function parkWithHuman(conversationId: string, note: string): Promise<void> {
  const moved = await db
    .update(schema.conversations)
    .set({ status: "handoff" })
    .where(
      and(eq(schema.conversations.id, conversationId), ne(schema.conversations.status, "handoff")),
    )
    .returning({ id: schema.conversations.id })
  if (moved.length > 0)
    await persistMessage(conversationId, "assistant", [{ type: "text", text: note }])
}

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
    const lang = (agent?.language ?? "uz") as keyof typeof WIDGET_GREETING_FALLBACK
    const ui = Object.hasOwn(WIDGET_LABELS, lang) ? lang : "en"
    return {
      title: w.title || agent?.name || "Replyra",
      accentColor: w.accentColor,
      // Тот же расчёт показывает превью в кабинете (WidgetConnect).
      greeting: widgetGreeting(w.greeting, lang),
      inputPlaceholder:
        lang === "ru" ? "Напишите сообщение…" : lang === "en" ? "Type a message…" : "Xabar yozing…",
      // Тексты отказов приезжают вместе с конфигом: скрипт виджета живёт на
      // чужом сайте и не имеет доступа к нашим локалям, а посетителю магазина
      // нужна фраза на его языке, а не код ошибки.
      errors: widgetErrors(lang),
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
      // Отказы при паузе и квоте тоже считаются: сообщение теперь пишется в
      // базу, и без лимита один посетитель заваливал бы кабинет магазина.
      if (!visitorLimiter.allowKey(visitorKey(request, body.sessionId)))
        return fail(429, "too_many_messages")
      if (!visitorLimiter.allowGlobal()) return fail(429, "busy")

      const agent = await getAgent(w.workspaceId, w.agentId)
      if (!agent) return fail(404, "agent_not_found")

      // Бан — первым и намеренно не через fail(): у квоты и паузы есть свой
      // вежливый ответ покупателю, а забаненный воркспейс обязан молчать.
      // Решение владельца платформы не выносится наружу, поэтому 204 без
      // тела: виджет ничего не показывает, для покупателя это выглядит как
      // «бизнес не отвечает».
      if (await isOwnerBanned(w.workspaceId)) {
        set.status = 204
        return
      }

      const quota = await checkQuota(w.workspaceId)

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
      //
      // Стоит ДО сохранения: сообщения при паузе и квоте теперь пишутся в базу,
      // и без потолка чужой скрипт с новым sessionId на каждый запрос плодил
      // бы диалоги в кабинете магазина.
      //
      // Код busy, а не too_many_messages: потолок общий на весь виджет, и
      // посетителю, написавшему первое сообщение, «вы отправили слишком
      // много» было бы неправдой.
      if (!(await allowDaily(`wg:${params.key}`, dailyCapForQuota(quota.quota))))
        return fail(429, "busy")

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
              ...(body.source === "qr" ? { source: "qr" } : {}),
            })
            .returning()
        )[0]
      // Гость пришёл с QR-таблички (страница чата /c/<ключ>?s=qr): жалобу агент
      // сразу передаёт владельцу — см. QR_COMPLAINT_RULE.
      const fromQr = conversation.source === "qr" || body.source === "qr"
      if (fromQr && conversation.source !== "qr") {
        await db
          .update(schema.conversations)
          .set({ source: "qr" })
          .where(eq(schema.conversations.id, conversation.id))
      }

      // Сообщение посетителя сохраняется ДО проверок паузы и квоты — как в
      // Telegram. Раньше обе проверки стояли выше, и «Здравствуйте, хочу две
      // футболки, мой телефон …» исчезало бесследно: в «Диалогах» его не было,
      // а посетителю при этом обещали ответ менеджера.
      const text = body.text.slice(0, 2000)
      await persistMessage(conversation.id, "user", [{ type: "text", text }])
      void syncLeadIfNew(conversation, text).catch(() => {})

      // Пауза останавливает ВСЕ каналы, включая чат на сайте: иначе
      // «Приостановить» выключает бота, но виджет продолжает отвечать и жечь
      // квоту владельца. А лимит тарифа гейтит виджет ровно как остальные
      // каналы. В обоих случаях ответить может только человек — диалог уходит
      // ему, посетителя просим оставить контакт.
      const errors = widgetErrors(agent.language)
      if (agent.status === "paused") {
        await parkWithHuman(conversation.id, errors.paused)
        return fail(409, "agent_paused")
      }
      if (!quota.allowed) {
        await parkWithHuman(conversation.id, errors.quota)
        return fail(402, "quota_exceeded")
      }

      // Диалог у человека — кнопка «Ответить самому» в кабинете, передача
      // агентом (requestHuman) или пауза и квота выше. Три канала из четырёх
      // это уважают, а виджет не проверял статус вовсе: человек пишет клиенту
      // сам, и одновременно ему отвечает агент. Сообщение уже сохранено —
      // оператор его увидит.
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
      // Склад (BILLZ), если подключён. Сбой чтения подключения не стоит ответа.
      const stockLookup = await getStockLookup(w.workspaceId).catch(() => null)
      // Пользовательские инструменты агента: виджет — тот же агент, что и в
      // мессенджерах. Сбой чтения не стоит ответа — отвечаем без инструментов.
      const webhookTools = await agentWebhookTools(w.workspaceId, w.agentId).catch(() => [])
      const result = await buildAgent({
        model,
        stockLookup,
        webhookTools,
        systemPrompt: composeSystemPrompt({
          ownPrompt: agent.systemPrompt,
          name: agent.name,
          language: agent.language,
          extraRules: [
            "Faqat bilimlar bazasidagi maʼlumotga tayaning.",
            fromQr ? QR_COMPLAINT_RULE : "",
            outOfHoursRule(agent.hoursJson) ?? "",
          ]
            .filter(Boolean)
            .join(" "),
          customerMessage: text,
        }),
        temperature: agent.temperature / 100,
        workspaceId: w.workspaceId,
        agentId: w.agentId,
        ragEnabled: Boolean(kb),
        knowledgeContext,
        // Передача человеку и пробелы базы знаний — см. packages/ai/agents.ts.
        conversationId: conversation.id,
        channel: "widget",
        question: text,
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
          // Агент передал диалог человеку (requestHuman) — в начале хода статус
          // был другим, иначе мы вышли бы выше. Владелец узнаёт в Telegram:
          // написать посетителю из кабинета нельзя, остаётся его контакт.
          const [after] = await db
            .select({ status: schema.conversations.status })
            .from(schema.conversations)
            .where(eq(schema.conversations.id, conversation.id))
            .limit(1)
            .catch(() => [])
          if (after?.status === "handoff") {
            await alertOwnerOfWebHandoff({
              workspaceId: w.workspaceId,
              conversationId: conversation.id,
              text,
              fromQr,
            })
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
        // "qr" — посетитель пришёл с QR-таблички в заведении.
        source: t.Optional(t.Literal("qr")),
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
      // «Уже есть» и вставка — атомарно (см. createAgentWidget).
      const widget = await createAgentWidget(ws.id, body.agentId, {
        title: body.title ?? "",
        greeting: body.greeting ?? "",
        allowedOrigins: origins.value ?? "",
        accentColor: body.accentColor ?? DEFAULT_ACCENT,
      })
      if (!widget) {
        set.status = 409
        return { error: "widget_already_exists" }
      }
      // Канал подключён — агент перестаёт быть черновиком.
      await activateAgentOnChannelConnect(ws.id, body.agentId)
      set.status = 201
      return widget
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
