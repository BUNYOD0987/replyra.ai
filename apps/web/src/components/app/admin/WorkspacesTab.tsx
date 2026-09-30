"use client"

import { getPlan } from "@replyra/shared/plans"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"
import ConfirmDialog from "./ConfirmDialog"
import UserDetailDialog from "./UserDetailDialog"
import { ASSIGNABLE_PLANS, type PlanId, type PlanPeriod, type Workspace } from "./admin-types"

const nf = new Intl.NumberFormat("ru-RU")

// Сроки ручной выдачи: те же 1/3/12, что у заявок, плюс бессрочно (null).
const PERIODS: PlanPeriod[] = [1, 3, 12, null]
const PERIOD_KEY = { 1: "planPeriod1", 3: "planPeriod3", 12: "planPeriod12" } as const

/** Срок по умолчанию: Enterprise идёт по договору — бессрочно, остальное — месяц. */
const defaultPeriod = (plan: PlanId): PlanPeriod => (plan === "enterprise" ? null : 1)

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

// Порядок и состав — как в карточке пользователя: сайт тоже канал, и без него
// колонка писала «—» клиенту с работающим виджетом.
const CHANNEL_BADGES: Array<{ key: keyof Workspace["channels"]; label: string | null }> = [
  { key: "telegram", label: "TG" },
  { key: "instagram", label: "IG" },
  { key: "whatsapp", label: "WA" },
  // null — подпись из словаря диалогов, та же, что видит клиент.
  { key: "widget", label: null },
  { key: "bitrix24", label: "B24" },
  { key: "amocrm", label: "amo" },
]

/**
 * Презентационная таблица рабочих пространств. Данные приходят через props.
 * canEditPlan=true — тариф редактируется select'ом (developer-консоль);
 * false — тариф показывается текстом только для чтения (support-консоль).
 */
export default function WorkspacesTab({
  rows,
  canEditPlan,
  canModerate = false,
  onChangePlan,
}: {
  rows: Workspace[]
  canEditPlan: boolean
  /** Бан и удаление. Отдельно от canEditPlan: это куда более тяжёлое право,
   * и сваливать их в один флаг значит однажды выдать оба вместе по ошибке. */
  canModerate?: boolean
  /** Сменить тариф на срок (null — бессрочно); true — получилось (строки
   * родитель перечитает сам). */
  onChangePlan?: (id: string, plan: PlanId, period: PlanPeriod) => Promise<boolean>
}) {
  const t = useTranslations("adminB")
  const tConv = useTranslations("conversationsB")
  const locale = useLocale() as "ru" | "uz" | "en"
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Выбор в select — только намерение. Пока смена не подтверждена, строка не
  // меняется, и контролируемый select сам возвращается к прежнему тарифу.
  // Текст диалога снимаем в момент выбора и не сбрасываем при закрытии: иначе
  // во время анимации закрытия он превращался бы в «— → —» или, после
  // перечитывания строк, в «Lite → Lite».
  const [pending, setPending] = useState<{
    id: string
    plan: PlanId
    from: string
    client: string
  } | null>(null)
  const [period, setPeriod] = useState<PlanPeriod>(1)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [planError, setPlanError] = useState(false)

  // Имя тарифа, как у клиента на странице «Оплата»: у id "free" имя «Start».
  const planName = (id: string) => getPlan(id)?.name[locale] ?? id

  async function confirmPlan() {
    if (!pending || !onChangePlan) return
    setSaving(true)
    setPlanError(false)
    const ok = await onChangePlan(pending.id, pending.plan, period)
    setSaving(false)
    if (ok) setConfirmOpen(false)
    else setPlanError(true)
  }

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("clients")}
        </h2>
      </div>
      {rows.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-6 py-3 font-medium">{t("owner")}</th>
                <th className="px-4 py-3 font-medium">{t("channels")}</th>
                <th className="px-4 py-3 font-medium">{t("agents")}</th>
                <th className="px-4 py-3 font-medium">{t("conversations")}</th>
                <th className="px-4 py-3 font-medium">{t("kb")}</th>
                <th className="px-4 py-3 font-medium">{t("usage")}</th>
                <th className="px-4 py-3 font-medium">{t("created")}</th>
                <th className="px-4 py-3 font-medium">{t("plan")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id} className="border-b last:border-0 hover:bg-accent/40">
                  <td className="px-6 py-3">
                    <button
                      type="button"
                      onClick={() => setSelectedId(w.id)}
                      title={t("details")}
                      className="text-left font-medium text-foreground hover:text-link hover:underline"
                    >
                      {w.ownerName ?? w.name}{" "}
                      <span aria-hidden className="text-muted-foreground">
                        ›
                      </span>
                    </button>
                    <div className="text-xs text-muted-foreground">{w.ownerEmail ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      {CHANNEL_BADGES.filter(({ key }) => w.channels[key]).map(({ key, label }) => (
                        <span
                          key={key}
                          className="whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary"
                        >
                          {label ?? tConv(`channel_${key}` as Parameters<typeof tConv>[0])}
                        </span>
                      ))}
                      {CHANNEL_BADGES.every(({ key }) => !w.channels[key]) && (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">{w.agents}</td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {w.conversations}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {w.knowledgeSources}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {nf.format(w.usedMessages)} /{" "}
                    {w.messageQuota === 0 ? "∞" : nf.format(w.messageQuota)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {fmtDate(w.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    {canEditPlan ? (
                      <select
                        value={w.plan}
                        disabled={saving && pending?.id === w.id}
                        onChange={(e) => {
                          setPlanError(false)
                          const plan = e.target.value as PlanId
                          setPending({
                            id: w.id,
                            plan,
                            from: w.plan,
                            client: w.ownerEmail ?? w.name,
                          })
                          setPeriod(defaultPeriod(plan))
                          setConfirmOpen(true)
                        }}
                        aria-label={t("changePlan")}
                        className="h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
                      >
                        {/* Легаси-алиас "start" назначить нельзя, но показать
                            его надо как есть — иначе select молча изобразил бы
                            первый тариф списка. */}
                        {!ASSIGNABLE_PLANS.includes(w.plan as PlanId) && (
                          <option value={w.plan} disabled>
                            {planName(w.plan)}
                          </option>
                        )}
                        {ASSIGNABLE_PLANS.map((p) => (
                          <option key={p} value={p}>
                            {planName(p)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span>{planName(w.plan)}</span>
                    )}
                    {/* Срок — прямо под тарифом: ручная выдача кончается
                        молча, и без даты перед глазами это не заметить. */}
                    {(w.periodEnd || w.plan !== "free") && (
                      <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">
                        {w.periodEnd
                          ? t("planUntil", { date: fmtDate(w.periodEnd) })
                          : t("planForever")}
                        {w.manual ? ` · ${t("planManual")}` : ""}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <UserDetailDialog
        workspaceId={selectedId}
        canModerate={canModerate}
        onClose={() => setSelectedId(null)}
      />
      <ConfirmDialog
        open={confirmOpen}
        title={t("planConfirmTitle")}
        description={
          pending
            ? t("planConfirmDesc", {
                client: pending.client,
                from: planName(pending.from),
                to: planName(pending.plan),
              })
            : ""
        }
        confirmLabel={t("changePlan")}
        busy={saving}
        error={planError ? t("planErr") : null}
        onConfirm={() => void confirmPlan()}
        onCancel={() => setConfirmOpen(false)}
      >
        <label className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          {t("planPeriod")}
          <select
            value={period === null ? "forever" : String(period)}
            onChange={(e) =>
              setPeriod(
                e.target.value === "forever" ? null : (Number(e.target.value) as PlanPeriod),
              )
            }
            disabled={saving}
            className="h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
          >
            {PERIODS.map((p) => (
              <option key={p ?? "forever"} value={p === null ? "forever" : String(p)}>
                {p === null ? t("planPeriodForever") : t(PERIOD_KEY[p])}
              </option>
            ))}
          </select>
        </label>
      </ConfirmDialog>
    </div>
  )
}
