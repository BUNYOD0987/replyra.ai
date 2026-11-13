"use client"

import { Loader2, Trash2, Warehouse } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type Status = { connected: false } | { connected: true; status: string; lastError: string | null }

/**
 * Карточка складской системы магазина — общая для BILLZ и МойСклад.
 *
 * Владелец вставляет ключ (или токен), и агент в разговоре называет цену и
 * остаток товара на эту минуту. Мы только читаем каталог: в складской системе
 * ничего не меняется. Ключ проверяется запросом в неё до сохранения — неверный
 * не сохранится, и владелец узнает об этом сразу, а не от клиента.
 *
 * Системы отличаются только текстами и адресом API, поэтому карточка одна:
 * так они и выглядят, и ведут себя одинаково.
 */

/** Отказы разные: неверный ключ чинит владелец, недоступность системы — нет. */
const ERROR_KEY: Record<string, string> = {
  invalid_key: "errKey",
  forbidden: "errForbidden",
  rate_limited: "errUnavailable",
  unavailable: "errUnavailable",
  bad_response: "errUnavailable",
}

type Result = { data: unknown; error: unknown }

export default function WarehouseConnect({
  ns,
  inputName,
  load: loadStatus,
  connect: sendKey,
  remove: disconnect,
}: {
  /** Раздел словаря с текстами этой системы. */
  ns: "connect.billz" | "connect.moysklad"
  /** Имя поля: по нему браузер не должен принять ключ за пароль от кабинета. */
  inputName: string
  load: () => Promise<Result>
  connect: (key: string) => Promise<Result>
  remove: () => Promise<{ error: unknown }>
}) {
  const t = useTranslations(ns)
  const tc = useTranslations("common")
  const [key, setKey] = useState("")
  const [state, setState] = useState<Status | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  // Не узнали, подключён ли склад, — не показываем форму подключения поверх
  // давно работающего подключения.
  const [loadFailed, setLoadFailed] = useState(false)

  async function refresh() {
    const { data, error: loadError } = await loadStatus()
    if (loadError || !data) {
      setLoadFailed(true)
      return
    }
    setLoadFailed(false)
    setState(data as Status)
  }

  function load() {
    refresh().catch(() => setLoadFailed(true))
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    load()
  }, [])

  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!key.trim()) return
    setLoading(true)
    try {
      const { data, error: reqError } = await sendKey(key.trim())
      if (reqError) {
        const failure = reqError as { status?: number; value?: { error?: string } }
        // 422 — ключ слишком короткий: до склада не дошло, но для владельца это
        // тот же «ключ не подошёл».
        setError(
          t(
            ERROR_KEY[failure.value?.error ?? ""] ??
              (failure.status === 422 ? "errKey" : "errGeneric"),
          ),
        )
        return
      }
      setKey("")
      setState(data as Status)
    } finally {
      setLoading(false)
    }
  }

  async function remove() {
    setError("")
    const { error: reqError } = await disconnect()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    setState({ connected: false })
  }

  const broken = state?.connected && state.status !== "active"
  const inputCls =
    "min-w-[11rem] flex-1 h-12 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-success/15 text-success">
          <Warehouse className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
          </h3>
          <p className="text-sm leading-snug text-muted-foreground">{t("desc")}</p>
        </div>
      </div>

      {loadFailed ? (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {tc("loadError")}
          <button type="button" onClick={load} className="font-medium text-link hover:underline">
            {tc("retry")}
          </button>
        </p>
      ) : state === null ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {t("loading")}
        </p>
      ) : (
        <>
          {state.connected && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
              <div className="text-sm text-foreground">
                {t("connected")}{" "}
                <span className={`text-xs ${broken ? "text-destructive" : "text-success"}`}>
                  · {broken ? t("statusError") : t("statusActive")}
                </span>
              </div>
              <button
                type="button"
                onClick={remove}
                className="text-muted-foreground transition-colors hover:text-destructive"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}

          {state.connected && !broken ? (
            <p className="text-xs leading-relaxed text-muted-foreground">{t("connectedHint")}</p>
          ) : (
            <>
              {broken && (
                <p className="mb-3 text-xs leading-relaxed text-destructive">
                  {t(
                    state.connected && state.lastError === "forbidden" ? "errForbidden" : "errKey",
                  )}
                </p>
              )}
              <form onSubmit={connect} className="flex flex-wrap gap-2.5">
                {/* Обычное текстовое поле, а не пароль: в поле-пароль браузер
                    подставляет сохранённый пароль от кабинета, и он уходил бы
                    в складскую систему вместо ключа. */}
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={t("keyPh")}
                  aria-label={t("keyPh")}
                  name={inputName}
                  type="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-1p-ignore
                  data-lpignore="true"
                  className={inputCls}
                />
                <button
                  type="submit"
                  disabled={loading || !key.trim()}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-opacity disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {broken ? t("replace") : t("submit")}
                </button>
              </form>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("hint")}</p>
            </>
          )}
        </>
      )}

      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}
    </div>
  )
}
