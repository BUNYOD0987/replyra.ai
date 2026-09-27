import { describe, expect, test } from "bun:test"
import { isTelegramIp } from "../src/lib/telegram-ip"

/**
 * Промахи вебхука (чужой botId, неверный секрет) считаются по IP и после 60 в
 * минуту блокируются. Но у бота, удалённого мимо кабинета, вебхук остаётся у
 * Telegram, и его апдейты — промахи с адресов самого Telegram, общих для всех
 * ботов. Без исключения чужой брошенный бот мог бы заблокировать апдейты наших.
 */
describe("isTelegramIp", () => {
  test("адреса из подсетей Telegram", () => {
    expect(isTelegramIp("149.154.160.0")).toBe(true)
    expect(isTelegramIp("149.154.167.220")).toBe(true)
    expect(isTelegramIp("149.154.175.255")).toBe(true)
    expect(isTelegramIp("91.108.4.1")).toBe(true)
    expect(isTelegramIp("91.108.7.255")).toBe(true)
  })

  test("соседние адреса вне подсетей — не Telegram", () => {
    expect(isTelegramIp("149.154.159.255")).toBe(false)
    expect(isTelegramIp("149.154.176.0")).toBe(false)
    expect(isTelegramIp("91.108.3.255")).toBe(false)
    expect(isTelegramIp("91.108.8.0")).toBe(false)
    expect(isTelegramIp("202.79.186.228")).toBe(false)
  })

  test("мусор и IPv6 — не Telegram", () => {
    expect(isTelegramIp("unknown")).toBe(false)
    expect(isTelegramIp("")).toBe(false)
    expect(isTelegramIp("149.154.167")).toBe(false)
    expect(isTelegramIp("149.154.167.300")).toBe(false)
    expect(isTelegramIp("::1")).toBe(false)
  })
})
