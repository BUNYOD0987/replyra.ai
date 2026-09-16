import { expect, test } from "bun:test"
import { getPlan } from "@replyra/shared/plans"
import type { AuditEntry } from "./admin-types"
import { auditView } from "./audit-view"

const planName = (id: string) => getPlan(id)?.name.ru ?? id

function entry(over: Partial<AuditEntry>): AuditEntry {
  return {
    id: "a1",
    action: "admin.plan.change",
    payloadJson: null,
    createdAt: "2026-09-16T10:00:00.000Z",
    actorEmail: null,
    workspaceName: null,
    ...over,
  }
}

test("бан: цель — email пользователя из payload, причина — деталь", () => {
  const v = auditView(
    entry({
      action: "user.ban",
      actorEmail: "dev@replyra.test",
      payloadJson: JSON.stringify({ email: "spam@example.test", reason: "спам" }),
    }),
    planName,
  )
  expect(v.labelKey).toBe("userBan")
  expect(v.actor).toBe("dev@replyra.test")
  expect(v.target).toBe("spam@example.test")
  expect(v.detail).toBe("спам")
})

test("разбан и удаление подписаны, цель — пользователь", () => {
  const payloadJson = JSON.stringify({ email: "u@example.test" })
  expect(auditView(entry({ action: "user.unban", payloadJson }), planName)).toMatchObject({
    labelKey: "userUnban",
    target: "u@example.test",
  })
  expect(auditView(entry({ action: "user.delete", payloadJson }), planName)).toMatchObject({
    labelKey: "userDelete",
    target: "u@example.test",
  })
})

test("активация заявки: автор из payload.by, тариф именем, срок", () => {
  const v = auditView(
    entry({
      action: "plan_request.activate",
      workspaceName: "Магазин",
      payloadJson: JSON.stringify({ requestId: "r1", plan: "lite", months: 3, by: "owner@x.test" }),
    }),
    planName,
  )
  expect(v.labelKey).toBe("planRequestActivate")
  expect(v.actor).toBe("owner@x.test")
  expect(v.values).toEqual({ plan: "Lite", months: 3 })
  expect(v.target).toBe("Магазин")
})

test("смена тарифа: имя тарифа в подписи, без детали после тире", () => {
  const v = auditView(
    entry({
      actorEmail: "dev@replyra.test",
      workspaceName: "Клиника",
      payloadJson: JSON.stringify({ plan: "free", by: "dev@replyra.test" }),
    }),
    planName,
  )
  expect(v.values.plan).toBe("Start")
  expect(v.detail).toBeNull()
})

test("колонка автора главнее payload.by", () => {
  const v = auditView(
    entry({ actorEmail: "real@x.test", payloadJson: JSON.stringify({ by: "old@x.test" }) }),
    planName,
  )
  expect(v.actor).toBe("real@x.test")
})

test("CRM: портал или аккаунт — деталь; неизвестный код — без ключа", () => {
  expect(
    auditView(
      entry({
        action: "crm.bitrix24.connect",
        payloadJson: JSON.stringify({ portal: "shop.bitrix24.ru" }),
      }),
      planName,
    ).detail,
  ).toBe("shop.bitrix24.ru")
  const unknown = auditView(entry({ action: "something.new", payloadJson: "{broken" }), planName)
  expect(unknown.labelKey).toBeNull()
  expect(unknown.actor).toBeNull()
  expect(unknown.target).toBeNull()
})
