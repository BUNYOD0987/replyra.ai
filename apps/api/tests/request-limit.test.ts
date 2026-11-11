import { describe, expect, test } from "bun:test"
import {
  PEER_LIMIT_PER_MINUTE,
  REQUEST_LIMIT_PER_MINUTE,
  WEBHOOK_MISS_LIMIT_PER_MINUTE,
  isExemptFromRequestLimit,
  peerIpOf,
  withinRequestLimits,
} from "../src/lib/request-limit"
import { API_URL } from "./helpers"

/**
 * Глобальный потолок запросов на IP — единственное, что стоит между
 * двухъядерным сервером и обычным флудом: API торчит наружу напрямую по
 * sslip-адресу, мимо защиты Vercel, а адрес публичен в логах Certificate
 * Transparency. Потолок не спасает от объёмной атаки (пакеты всё равно
 * доедут), но отсекает прикладной флуд до обращения к базе и модели.
 */

describe("что не считается", () => {
  test("health вне лимита — иначе мониторинг сам себя забанит", () => {
    expect(isExemptFromRequestLimit("/health")).toBe(true)
  })

  test("вебхуки вне лимита: Telegram шлёт с своих адресов пачками", () => {
    expect(isExemptFromRequestLimit("/telegram/webhook/abc")).toBe(true)
    expect(isExemptFromRequestLimit("/instagram/webhook")).toBe(true)
    expect(isExemptFromRequestLimit("/whatsapp/webhook")).toBe(true)
    expect(isExemptFromRequestLimit("/voice/webhook")).toBe(true)
    expect(isExemptFromRequestLimit("/billing/click/complete")).toBe(true)
    expect(isExemptFromRequestLimit("/billing/payme/")).toBe(true)
  })

  test("обычные маршруты считаются", () => {
    expect(isExemptFromRequestLimit("/agents")).toBe(false)
    expect(isExemptFromRequestLimit("/conversations")).toBe(false)
    expect(isExemptFromRequestLimit("/api/auth/sign-in/email")).toBe(false)
  })
})

describe("сам потолок", () => {
  test("щедрый: живой человек его не заметит", () => {
    // Открытая вкладка кабинета — это десятки запросов в минуту, не сотни.
    expect(REQUEST_LIMIT_PER_MINUTE).toBeGreaterThanOrEqual(300)
  })

  test("но заметно ниже того, что уложит два ядра", () => {
    expect(REQUEST_LIMIT_PER_MINUTE).toBeLessThanOrEqual(1200)
  })
})

/**
 * Второй потолок — на реального собеседника.
 *
 * clientIpOf верит адресу, который заявил сервер сайта под общим секретом
 * (см. client-ip.test.ts). peerIpOf смотрит на правый конец x-forwarded-for,
 * который переписывает сам Caddy, — его заголовком не объявишь, даже зная
 * секрет.
 */
describe("адрес реального собеседника", () => {
  const req = (h: Record<string, string>) => new Request("https://x/y", { headers: h })

  test("берётся правый конец x-forwarded-for, а не заявленные заголовки", () => {
    expect(
      peerIpOf(
        req({
          "x-replyra-client-ip": "203.0.113.7",
          "x-forwarded-for": "6.6.6.6, 198.51.100.4",
        }),
      ),
    ).toBe("198.51.100.4")
  })

  test("заявленный адрес не меняет собеседника", () => {
    const claimed = req({
      "x-replyra-client-ip": "1.1.1.1",
      "x-forwarded-for": "2.2.2.2, 198.51.100.4",
    })
    expect(peerIpOf(claimed)).toBe("198.51.100.4")
  })

  test("потолок собеседника заведомо щедрее личного: за ним все, кто идёт через Vercel", () => {
    expect(PEER_LIMIT_PER_MINUTE).toBeGreaterThan(REQUEST_LIMIT_PER_MINUTE)
  })
})

/**
 * Оба потолка вместе. Сайт живёт на том же сервере и ходит в API по
 * внутренней сети, мимо Caddy: адреса собеседника у этих запросов нет, и без
 * исключения все посетители кабинета делили бы одну корзину `unknown`.
 */
describe("решение по двум потолкам", () => {
  const SECRET = "s3cret-s3cret-s3cret-s3cret"
  const req = (h: Record<string, string>) => new Request("https://x/agents", { headers: h })
  /** Счётчики-заглушки: запоминают, кого спросили, и отвечают заданным. */
  const counters = (client = true, peer = true) => {
    const asked = { client: [] as string[], peer: [] as string[] }
    return {
      asked,
      deps: {
        secret: SECRET,
        allowRequest: async (ip: string) => {
          asked.client.push(ip)
          return client
        },
        allowPeer: async (ip: string) => {
          asked.peer.push(ip)
          return peer
        },
      },
    }
  }

  test("отбитый личным потолком запрос общую корзину не наполняет", async () => {
    // Иначе один адрес, который частит в кабинет, выбирал бы общие 5000 в
    // минуту уже отклонёнными запросами — и кабинет закрывался бы у всех.
    const c = counters(false)
    const ok = await withinRequestLimits(req({ "x-forwarded-for": "198.51.100.4" }), c.deps)
    expect(ok).toBe(false)
    expect(c.asked.peer).toEqual([])
  })

  test("свой сайт по внутренней сети: считается посетитель, а не общий собеседник", async () => {
    const c = counters()
    const ok = await withinRequestLimits(
      req({ "x-replyra-forward-secret": SECRET, "x-replyra-client-ip": "203.0.113.7" }),
      c.deps,
    )
    expect(ok).toBe(true)
    expect(c.asked.client).toEqual(["203.0.113.7"])
    expect(c.asked.peer).toEqual([])
  })

  test("и личный потолок посетителя за сайтом по-прежнему действует", async () => {
    const c = counters(false)
    const ok = await withinRequestLimits(
      req({ "x-replyra-forward-secret": SECRET, "x-replyra-client-ip": "203.0.113.7" }),
      c.deps,
    )
    expect(ok).toBe(false)
  })

  test("верный секрет СНАРУЖИ от потолка собеседника не освобождает", async () => {
    // Утёкший секрет присылают через Caddy, а он всегда пишет x-forwarded-for.
    const c = counters()
    await withinRequestLimits(
      req({
        "x-replyra-forward-secret": SECRET,
        "x-replyra-client-ip": "203.0.113.7",
        "x-forwarded-for": "198.51.100.4",
      }),
      c.deps,
    )
    expect(c.asked.peer).toEqual(["198.51.100.4"])
  })

  test("без секрета внутренний запрос остаётся под общим потолком", async () => {
    const c = counters()
    await withinRequestLimits(req({ "x-replyra-client-ip": "203.0.113.7" }), c.deps)
    expect(c.asked.peer).toEqual(["unknown"])
    // И заявленному адресу без секрета не верим.
    expect(c.asked.client).toEqual(["unknown"])
  })

  test("неверный секрет — то же, что его отсутствие", async () => {
    const c = counters()
    await withinRequestLimits(
      req({ "x-replyra-forward-secret": "wrong", "x-replyra-client-ip": "203.0.113.7" }),
      c.deps,
    )
    expect(c.asked.peer).toEqual(["unknown"])
  })

  test("переполненная корзина собеседника запрос отбивает", async () => {
    const c = counters(true, false)
    expect(await withinRequestLimits(req({ "x-forwarded-for": "198.51.100.4" }), c.deps)).toBe(
      false,
    )
  })
})

describe("потолок промахов по вебхуку", () => {
  test("щедрее любого разумного числа ошибок, но конечен", () => {
    // Настоящий Telegram промахов не делает вовсе: корректный botId и секрет.
    // Потолок нужен против чужого, который гонит запросы с выдуманными id.
    expect(WEBHOOK_MISS_LIMIT_PER_MINUTE).toBeGreaterThanOrEqual(10)
    expect(WEBHOOK_MISS_LIMIT_PER_MINUTE).toBeLessThanOrEqual(300)
  })

  test("вебхуки по-прежнему вне общего потолка — всплеск очереди Telegram законен", () => {
    expect(isExemptFromRequestLimit("/telegram/webhook/abc")).toBe(true)
  })
})

describe("боевой путь", () => {
  test("health отвечает и не съедает лимит", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${API_URL}/health`)
      expect(res.status).toBe(200)
    }
  })
})
