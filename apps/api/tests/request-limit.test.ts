import { describe, expect, test } from "bun:test"
import {
  PEER_LIMIT_PER_MINUTE,
  REQUEST_LIMIT_PER_MINUTE,
  WEBHOOK_MISS_LIMIT_PER_MINUTE,
  clientIpOf,
  isExemptFromRequestLimit,
  peerIpOf,
} from "../src/lib/request-limit"
import { API_URL } from "./helpers"

/**
 * Глобальный потолок запросов на IP — единственное, что стоит между
 * двухъядерным сервером и обычным флудом: API торчит наружу напрямую по
 * sslip-адресу, мимо защиты Vercel, а адрес публичен в логах Certificate
 * Transparency. Потолок не спасает от объёмной атаки (пакеты всё равно
 * доедут), но отсекает прикладной флуд до обращения к базе и модели.
 */

describe("выбор адреса клиента", () => {
  const req = (h: Record<string, string>) => new Request("https://x/y", { headers: h })

  test("сначала x-vercel-forwarded-for — его через прокси не подделать", () => {
    expect(
      clientIpOf(
        req({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 9.9.9.9" }),
      ),
    ).toBe("203.0.113.7")
  })

  test("иначе ПРАВЫЙ конец x-forwarded-for — левый клиент дописывает сам", () => {
    // Левый конец подделывается свободно: если ключеваться им, злоумышленник
    // шлёт новый фальшивый адрес на каждый запрос и лимита для него нет.
    expect(clientIpOf(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }))).toBe("203.0.113.9")
  })

  test("без заголовков — общее ведро, а не пропуск", () => {
    expect(clientIpOf(req({}))).toBe("unknown")
  })
})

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
 * clientIpOf доверяет x-vercel-forwarded-for, и это верно ДЛЯ ТРАФИКА ЧЕРЕЗ
 * VERCEL. Но API доступен и напрямую по sslip-адресу, а Caddy этот заголовок
 * не срезает: стуча в обход прокси, можно объявлять себя новым адресом на
 * каждый запрос. peerIpOf смотрит на правый конец x-forwarded-for, который
 * переписывает сам Caddy, — его заголовком не объявишь.
 */
describe("адрес реального собеседника", () => {
  const req = (h: Record<string, string>) => new Request("https://x/y", { headers: h })

  test("берётся правый конец x-forwarded-for, а не заявленные заголовки", () => {
    expect(
      peerIpOf(
        req({
          "x-vercel-forwarded-for": "203.0.113.7",
          "x-forwarded-for": "6.6.6.6, 198.51.100.4",
        }),
      ),
    ).toBe("198.51.100.4")
  })

  test("подделка x-vercel-forwarded-for не меняет собеседника", () => {
    const spoofed = req({
      "x-vercel-forwarded-for": "1.1.1.1",
      "x-forwarded-for": "2.2.2.2, 198.51.100.4",
    })
    expect(clientIpOf(spoofed)).toBe("1.1.1.1") // заявленный — какой захотел
    expect(peerIpOf(spoofed)).toBe("198.51.100.4") // фактический — какой есть
  })

  test("потолок собеседника заведомо щедрее личного: за ним все, кто идёт через Vercel", () => {
    expect(PEER_LIMIT_PER_MINUTE).toBeGreaterThan(REQUEST_LIMIT_PER_MINUTE)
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
