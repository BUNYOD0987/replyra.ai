import { z } from "zod"

export const ingestionPayload = z.object({
  sourceId: z.string(),
  workspaceId: z.string(),
})
export type IngestionPayload = z.infer<typeof ingestionPayload>

/**
 * Telegram has two carriers, and a job must name exactly one.
 *
 * `botId` — a @BotFather bot (webhook, grammy). `accountId` — the owner's
 * PERSONAL account over MTProto, which answers from the number their customers
 * already write to. Both land in the same conversation channel ("telegram")
 * and share the whole inbound pipeline; only delivery differs.
 *
 * The exclusivity is enforced here rather than by convention: a payload
 * carrying both would be ambiguous at the send step, and one carrying neither
 * would be undeliverable — both fail loudly at enqueue instead of silently at
 * 3 a.m.
 */
const exactlyOneCarrier = (d: { botId?: string; accountId?: string }) =>
  Boolean(d.botId) !== Boolean(d.accountId)
const carrierError = { message: "telegram payload needs exactly one of botId / accountId" }

/**
 * Бизнес-аккаунт (Telegram Business): тот же бот (`botId`), но сообщение
 * пришло в чат владельца, а не боту, и ответ уходит от имени владельца —
 * sendMessage с этим business_connection_id.
 */
const businessConnectionId = z.string().optional()

export const telegramOutboundPayload = z
  .object({
    botId: z.string().optional(),
    accountId: z.string().optional(),
    businessConnectionId,
    chatId: z.string(),
    conversationId: z.string(),
    text: z.string(),
    /**
     * Кнопка «оставить номер» под полем ввода (request_contact): подпись на
     * языке человека. Клавиатура остаётся, пока её не уберут removeKeyboard.
     */
    contactButton: z.string().optional(),
    /** Убрать клавиатуру — номер уже оставили. */
    removeKeyboard: z.boolean().optional(),
    /**
     * Inline-кнопки под сообщением (оценка 👍/👎). Крепится только к
     * последнему куску сообщения, как reply-клавиатура.
     */
    inlineKeyboard: z
      .array(z.tuple([z.object({ text: z.string(), callbackData: z.string() })]))
      .max(8)
      .optional(),
  })
  .refine(exactlyOneCarrier, carrierError)
export type TelegramOutboundPayload = z.infer<typeof telegramOutboundPayload>

export const telegramInboundPayload = z
  .object({
    botId: z.string().optional(),
    accountId: z.string().optional(),
    businessConnectionId,
    workspaceId: z.string(),
    agentId: z.string(),
    chatId: z.string(),
    text: z.string(),
    contactName: z.string().optional(),
    // language_code из профиля Telegram. Для команды без слов (/start) это
    // единственный честный сигнал о языке человека.
    languageCode: z.string().optional(),
    // @username в Telegram — по нему владелец пишет человеку напрямую.
    username: z.string().optional(),
    // Telegram delivers photo/voice/document/... under the same `message` update
    // we subscribe to. Those arrive as kind "unsupported" (with `mediaKind`
    // naming the attachment) so the worker can answer with a fallback rather than
    // dropping the update silently. Defaulted for jobs enqueued before this field
    // existed.
    kind: z.enum(["text", "unsupported", "media", "contact"]).default("text"),
    mediaKind: z.string().optional(),
    // kind "media" — вложение, которое агент читает сам: голосовое (mediaKind
    // "voice") или фото ("photo"). Воркер скачивает файл у Bot API по fileId и
    // превращает его в текст. Подпись к фото приходит в `text`.
    media: z
      .object({
        fileId: z.string(),
        mimeType: z.string().optional(),
        durationSec: z.number().optional(),
        fileSize: z.number().optional(),
      })
      .optional(),
    // Часть альбома: Telegram присылает каждое фото альбома отдельным
    // сообщением с общим media_group_id, а подпись — только у одного. Воркер
    // собирает части по этому ключу и отвечает один раз на весь альбом.
    // `messageId` — порядок частей внутри альбома.
    mediaGroupId: z.string().optional(),
    messageId: z.number().optional(),
    /**
     * kind "contact" — человек нажал «оставить номер» (или переслал контакт).
     * `own` — это его собственный номер, а не чужая визитка.
     */
    contact: z
      .object({
        phone: z.string(),
        name: z.string().optional(),
        own: z.boolean(),
      })
      .optional(),
    /**
     * Сообщение пришло, пока владелец сам вёл этот чат с личного аккаунта.
     * Сохранить в транскрипт и в CRM — да, автоответ — нет. Раньше такие
     * сообщения выбрасывались до постановки в очередь, и переписка клиента
     * не сохранялась нигде.
     */
    holdActive: z.boolean().optional(),
    /**
     * Отложенная задача серии сообщений (services/telegram-burst): id исходной
     * входящей задачи последнего сообщения. По нему задача узнаёт, последняя
     * ли она в серии, и забирает все сообщения, которые человек написал подряд.
     */
    burstToken: z.string().optional(),
    /**
     * Повтор из кабинета: владелец нажал «Вернуть боту», а последнее сообщение
     * клиента пришло во время перехвата и осталось без ответа. Сообщение уже в
     * транскрипте — воркер не сохраняет его второй раз, только отвечает.
     */
    replay: z.boolean().optional(),
  })
  .refine(exactlyOneCarrier, carrierError)
export type TelegramInboundPayload = z.infer<typeof telegramInboundPayload>

// ── Instagram (Meta Graph API) ───────────────────────────────────
// Inbound: a customer DM. `senderId` is the IG-scoped id the Send API expects
// back as the recipient. `accountId` routes to the connected IG account row.
export const instagramInboundPayload = z.object({
  accountId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  senderId: z.string(),
  text: z.string(),
  senderName: z.string().optional(),
  // Вложение без текста: голосовое, фото, видео, стикер, пересланный пост или
  // рилс, упоминание в истории. `url` — ссылка CDN Meta на файл, `title` —
  // подпись поста/рилса. Воркер превращает вложение в текст до всех веток.
  // Необязательно: задачи, поставленные до этого поля, идут текстовым путём.
  attachment: z
    .object({
      kind: z.enum(["voice", "photo", "video", "sticker", "post", "reel", "story_mention", "file"]),
      url: z.string().optional(),
      title: z.string().optional(),
    })
    .optional(),
  // Человек ответил на историю бизнеса — текст ответа в `text`.
  storyReply: z.boolean().optional(),
  // Комментарий под постом, а не директ: ответ уходит туда же, под комментарий.
  commentId: z.string().optional(),
  // См. telegramInboundPayload.replay.
  replay: z.boolean().optional(),
})
export type InstagramInboundPayload = z.infer<typeof instagramInboundPayload>

export const instagramOutboundPayload = z.object({
  accountId: z.string(),
  recipientId: z.string(),
  // Ответить под этим комментарием (публично), а не в директ.
  commentId: z.string().optional(),
  conversationId: z.string(),
  text: z.string(),
})
export type InstagramOutboundPayload = z.infer<typeof instagramOutboundPayload>

// ── WhatsApp (Meta Cloud API) ────────────────────────────────────
// Inbound: a customer message. `fromPhone` is the E.164 the Send API expects
// back as `to`. `accountId` routes to the connected WhatsApp number row.
export const whatsappInboundPayload = z.object({
  accountId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  fromPhone: z.string(),
  text: z.string(),
  contactName: z.string().optional(),
  // См. telegramInboundPayload.replay.
  replay: z.boolean().optional(),
})
export type WhatsappInboundPayload = z.infer<typeof whatsappInboundPayload>

export const whatsappOutboundPayload = z.object({
  accountId: z.string(),
  toPhone: z.string(),
  conversationId: z.string(),
  text: z.string(),
})
export type WhatsappOutboundPayload = z.infer<typeof whatsappOutboundPayload>

// ── Workflow runtime ─────────────────────────────────────────────
// Where the run's replies go — everything the matching outbound payload needs
// besides conversationId/text. Built by the inbound worker (which has the
// channel ids in hand) so the workflow engine stays channel-agnostic.
export const workflowTarget = z.discriminatedUnion("channel", [
  // Telegram carries either a bot or a personal account — same rule as the
  // inbound/outbound payloads. Not re-refined here: the target is built by the
  // inbound worker from an already-validated payload, and a refinement inside a
  // discriminated-union member would defeat the discriminator.
  z.object({
    channel: z.literal("telegram"),
    botId: z.string().optional(),
    accountId: z.string().optional(),
    businessConnectionId,
    chatId: z.string(),
  }),
  z.object({
    channel: z.literal("instagram"),
    accountId: z.string(),
    recipientId: z.string(),
    commentId: z.string().optional(),
  }),
  z.object({ channel: z.literal("whatsapp"), accountId: z.string(), toPhone: z.string() }),
])
export type WorkflowTarget = z.infer<typeof workflowTarget>

/**
 * One workflow job = one uninterrupted segment of a run. The trigger job
 * starts at the graph's start node; a delay node re-enqueues this same
 * payload as a BullMQ delayed job with `resumeNodeId`/`runId`/`stepBase`
 * carrying the resume state — the run's memory lives in the payload, the DB
 * only logs it.
 */
export const workflowExecutePayload = z.object({
  workflowId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  conversationId: z.string(),
  target: workflowTarget,
  /** Customer message that triggered the run. */
  text: z.string(),
  // ── continuation state (present only on post-delay resume jobs) ──
  runId: z.string().optional(),
  resumeNodeId: z.string().optional(),
  /** Interpolation vars accumulated so far (aiText, apiResponse, …). */
  vars: z.record(z.string(), z.string()).default({}),
  /** Steps executed before this segment — continues the MAX_WORKFLOW_STEPS budget. */
  stepBase: z.number().int().min(0).default(0),
})
export type WorkflowExecutePayload = z.infer<typeof workflowExecutePayload>

// Ping-задача для e2e / health — Фаза 4.
export const maintenancePayload = z.object({
  task: z.string(),
  at: z.number(),
})
export type MaintenancePayload = z.infer<typeof maintenancePayload>

/**
 * AI Studio: генерация видео/картинки. Payload несёт только id строки —
 * воркер сам читает задание из БД (и его обновления не потеряются при ретрае).
 */
export const studioJobPayload = z.object({
  jobId: z.string(),
})
export type StudioJobPayload = z.infer<typeof studioJobPayload>

/**
 * Напоминание клиенту: воркер читает строку reminders по id — правки
 * (отмена) не теряются при ретрае.
 */
export const reminderPayload = z.object({ reminderId: z.string() })
export type ReminderPayload = z.infer<typeof reminderPayload>
