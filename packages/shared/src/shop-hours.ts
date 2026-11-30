/**
 * График работы магазина и поведение агента вне его.
 *
 * Владелец указывает часы в настройках агента (AgentForm): с 9:00 до 21:00,
 * выходной — воскресенье. Магазин в Узбекистане — время всегда Ташкент
 * (UTC+5, без перехода на летнее).
 *
 * Вне графика агент не молчит и не «закрывается»: клиент всё равно пишет,
 * чтобы получить ответ. Директива велит признать, что магазин закрыт, назвать
 * время открытия — и при этом нормально ответить по базе знаний.
 */

export type ShopHours = {
  /** «09:00» — открытие в Ташкенте. */
  open: string
  /** «21:00» — закрытие. */
  close: string
  /** Выходные в терминах JS Date.getDay(): 0 — воскресенье … 6 — суббота. */
  closedDays?: number[]
}

/** Разбор JSON из agents.hours_json. Битый или пустой — графика нет. */
export function parseShopHours(json: string | null | undefined): ShopHours | null {
  if (!json) return null
  try {
    const raw = JSON.parse(json) as Partial<ShopHours> | null
    if (!raw || typeof raw !== "object") return null
    const open = typeof raw.open === "string" && /^\d{2}:\d{2}$/.test(raw.open) ? raw.open : null
    const close =
      typeof raw.close === "string" && /^\d{2}:\d{2}$/.test(raw.close) ? raw.close : null
    if (!open || !close) return null
    const closedDays = Array.isArray(raw.closedDays)
      ? raw.closedDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : []
    return { open, close, closedDays: closedDays.length ? closedDays : undefined }
  } catch {
    return null
  }
}

const MINUTES_IN_DAY = 24 * 60

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + m
}

/** «21:00» → «21:00»; ночные графики (22:00–06:00) считаются через полночь. */
function openAt(hours: ShopHours, minuteOfDay: number, day: number): boolean {
  const closed = hours.closedDays?.includes(day) ?? false
  if (closed) return false
  const open = toMinutes(hours.open)
  const close = toMinutes(hours.close)
  if (close <= open) {
    // Через полночь: открыт, пока не наступило закрытие; выходной день — закрыт весь.
    return minuteOfDay >= open || minuteOfDay < close
  }
  return minuteOfDay >= open && minuteOfDay < close
}

/** Локальное время Ташкента: {день, минута суток}. */
export function tashkentTime(now: Date = new Date()): { day: number; minute: number } {
  // UTC+5 без летнего времени — прибавляем смещение и читаем UTC-геттеры.
  const t = new Date(now.getTime() + 5 * 60 * 60_000)
  return { day: t.getUTCDay(), minute: t.getUTCHours() * 60 + t.getUTCMinutes() }
}

/** Открыт ли магазин прямо сейчас. */
export function isShopOpen(hours: ShopHours, now: Date = new Date()): boolean {
  const { day, minute } = tashkentTime(now)
  return openAt(hours, minute, day)
}

const WEEKDAY_NAMES = [
  "воскресенье",
  "понедельник",
  "вторник",
  "среду",
  "четверг",
  "пятницу",
  "субботу",
]

/** Директива для модели, если сейчас вне графика; null — внутри графика или графика нет. */
export function outOfHoursRule(
  hoursJson: string | null | undefined,
  now: Date = new Date(),
): string | null {
  const hours = parseShopHours(hoursJson)
  if (!hours || isShopOpen(hours, now)) return null
  const { day, minute } = tashkentTime(now)
  // Через полночь «открывается сегодня» = время открытия прошлым днём уже прошло;
  // простая формулировка «время работы магазина: 09:00–21:00» честнее.
  const closedNote = hours.closedDays?.length
    ? ` Closed days: ${hours.closedDays
        .map((d) => WEEKDAY_NAMES[d] ?? "")
        .filter(Boolean)
        .join(", ")}.`
    : ""
  const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
  return [
    `OUT-OF-HOURS NOTICE: the customer is writing outside the shop's working hours (working hours: ${hours.open}–${hours.close} Tashkent time${closedNote}); it is now ${clock}.`,
    "Briefly acknowledge at the start of your reply, in the customer's language, that the shop is closed right now and when it opens — and then still answer the question from your knowledge and keep helping.",
    "Do not refuse to help, do not tell the customer to come back later, and do not promise a callback by staff.",
  ].join(" ")
}
