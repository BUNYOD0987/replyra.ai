import type { AuditEntry } from "./admin-types"

/**
 * Строка журнала действий: кто, что сделал, с чем и над кем.
 *
 * Чистая функция, чтобы правила чтения payload проверялись тестом, а не
 * глазами в консоли. Именно там всплыли дыры: сырые коды `user.ban` без
 * перевода, цель «(—)» у бана, автор «—» у заявки, хотя он есть в payload.
 */

// Коды действий журнала → ключи подписей (adminB.auditActions.*). Код без
// ключа показывается как есть — лучше сырой код, чем пустая строка.
export const AUDIT_LABEL: Record<string, string> = {
  "admin.plan.change": "planChange",
  "plan_request.activate": "planRequestActivate",
  "plan_request.cancel": "planRequestCancel",
  "admin.grant": "adminGrant",
  "admin.revoke": "adminRevoke",
  "support.reply": "supportReply",
  "user.ban": "userBan",
  "user.unban": "userUnban",
  "user.delete": "userDelete",
  "crm.bitrix24.connect": "b24Connect",
  "crm.bitrix24.disconnect": "b24Disconnect",
  "crm.amocrm.connect": "amoConnect",
  "crm.amocrm.disconnect": "amoDisconnect",
  "workflow.enabled": "wfOn",
  "workflow.disabled": "wfOff",
}

export type AuditView = {
  /** Автор; null — неизвестен. */
  actor: string | null
  /** Ключ подписи в adminB.auditActions или null — тогда показываем action. */
  labelKey: string | null
  /** Значения для ICU-подписи: тариф уже именем, срок в месяцах. */
  values: { plan: string; months: number }
  /** Деталь после тире: портал, аккаунт CRM, причина бана. */
  detail: string | null
  /** Над кем: воркспейс, а у платформенных действий — email пользователя. */
  target: string | null
}

function parsePayload(json: string | null): Record<string, unknown> {
  if (!json) return {}
  try {
    const p = JSON.parse(json) as unknown
    return p && typeof p === "object" ? (p as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null)

export function auditView(entry: AuditEntry, planName: (id: string) => string): AuditView {
  const p = parsePayload(entry.payloadJson)
  const plan = str(p.plan)
  return {
    // actor_id пуст у записей, сделанных от имени сервиса (включение тарифа по
    // заявке пишет автора только в payload.by), и у удалённого пользователя.
    actor: entry.actorEmail ?? str(p.by),
    labelKey: AUDIT_LABEL[entry.action] ?? null,
    // Тариф — внутри подписи через {plan}, а не хвостом « — lite»: «сменил
    // тариф на — lite» читалось как опечатка.
    values: { plan: plan ? planName(plan) : "—", months: Number(p.months) || 1 },
    detail: str(p.portal) ?? str(p.account) ?? str(p.reason),
    // Бан, разбан и удаление не принадлежат воркспейсу (workspace_id пуст по
    // замыслу — запись должна пережить удаление), цель — пользователь.
    target: entry.workspaceName ?? str(p.email),
  }
}
