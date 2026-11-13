"use client"

import { api } from "@/lib/api"
import { Loader2, Trash2, Warehouse } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

type PriceType = { key: string; name: string }
type Status =
  | { connected: false }
  | {
      connected: true
      status: string
      lastError: string | null
      baseUrl: string
      login: string
      hasStock: boolean
      hasPrice: boolean
      priceTypes: PriceType[]
      priceTypeKey: string | null
    }

/**
 * Карточка базы 1С. От BILLZ и МойСклад отличается по существу, поэтому своя:
 * у 1С нет общего адреса и ключа — у каждого магазина своя опубликованная
 * база, свой пользователь и своя конфигурация. Владелец вводит адрес, логин и
 * пароль; мы «ощупываем» базу и честно показываем, что в ней нашли: остатки,
 * цены, виды цен. Не нашли — так и пишем, а не показываем «подключено».
 */

/** Что из отказов чинит владелец (адрес, пароль, настройка базы), а что нет. */
const ERROR_KEY: Record<string, string> = {
  bad_address: "errAddress",
  invalid_key: "errKey",
  forbidden: "errForbidden",
  catalog_not_found: "errCatalog",
  // Ответили, но не данными 1С — по адресу что-то другое, не база.
  bad_response: "errCatalog",
  unavailable: "errUnavailable",
}

const inputCls =
  "h-12 w-full rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export default function OnecConnect() {
  const t = useTranslations("connect.onec")
  const tc = useTranslations("common")
  const [address, setAddress] = useState("")
  const [login, setLogin] = useState("")
  const [password, setPassword] = useState("")
  const [state, setState] = useState<Status | null>(null)
  const [loading, setLoading] = useState(false)
  const [savingPrice, setSavingPrice] = useState(false)
  const [error, setError] = useState("")
  // Не узнали, подключена ли база, — не показываем форму подключения поверх
  // давно работающего подключения.
  const [loadFailed, setLoadFailed] = useState(false)

  async function refresh() {
    const { data, error: loadError } = await api.onec.get()
    if (loadError || !data) {
      setLoadFailed(true)
      return
    }
    setLoadFailed(false)
    const next = data as Status
    setState(next)
    // Доступ перестал приниматься — адрес и пользователь уже известны, владельцу
    // остаётся ввести пароль, а не вспоминать всё заново.
    if (next.connected && next.status !== "active") {
      setAddress(next.baseUrl)
      setLogin(next.login)
    }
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
    if (!address.trim() || !login.trim()) return
    setLoading(true)
    try {
      const { data, error: reqError } = await api.onec.post({
        baseUrl: address.trim(),
        login: login.trim(),
        password,
      })
      if (reqError) {
        const failure = reqError as { status?: number; value?: { error?: string } }
        setError(
          t(
            ERROR_KEY[failure.value?.error ?? ""] ??
              (failure.status === 422 ? "errAddress" : "errGeneric"),
          ),
        )
        return
      }
      setPassword("")
      setState(data as Status)
    } finally {
      setLoading(false)
    }
  }

  async function choosePriceType(key: string) {
    setError("")
    setSavingPrice(true)
    try {
      const { data, error: reqError } = await api.onec.patch({ priceTypeKey: key || null })
      if (reqError) {
        setError(t("errPriceType"))
        return
      }
      setState(data as Status)
    } finally {
      setSavingPrice(false)
    }
  }

  async function remove() {
    setError("")
    const { error: reqError } = await api.onec.delete()
    if (reqError) {
      setError(t("errDelete"))
      return
    }
    setAddress("")
    setLogin("")
    setPassword("")
    setState({ connected: false })
  }

  const broken = state?.connected && state.status !== "active"
  // Подключено и работает — формы на экране нет, и ошибка (не сохранился вид
  // цен, не отключилось) показывается внизу карточки. С формой — под кнопкой.
  const working = Boolean(state?.connected && !broken)

  return (
    <div className="flex flex-col rounded-[20px] border bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3.5">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
          <Warehouse className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
            {t("title")}
            <span className="rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("beta")}
            </span>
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
              <div className="min-w-0">
                <div className="text-sm text-foreground">
                  {t("connected")}{" "}
                  <span className={`text-xs ${broken ? "text-destructive" : "text-success"}`}>
                    · {broken ? t("statusError") : t("statusActive")}
                  </span>
                </div>
                <div className="truncate text-xs text-muted-foreground">{state.baseUrl}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {t("user", { login: state.login })}
                </div>
              </div>
              <button
                type="button"
                onClick={remove}
                className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
                aria-label={t("remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}

          {state.connected && !broken ? (
            <>
              {/* Что нашлось в базе: конфигурации 1С разные, и «подключено» без
                  этих двух строк ничего не говорит о том, что увидит агент. */}
              <ul className="mb-3 space-y-1 text-sm">
                <li className={state.hasStock ? "text-foreground" : "text-destructive"}>
                  {t(state.hasStock ? "stockFound" : "stockMissing")}
                </li>
                <li className={state.hasPrice ? "text-foreground" : "text-destructive"}>
                  {t(state.hasPrice ? "priceFound" : "priceMissing")}
                </li>
              </ul>

              {!state.hasStock && !state.hasPrice && (
                <p className="mb-3 text-xs leading-relaxed text-destructive">{t("nothingFound")}</p>
              )}

              {state.hasPrice && state.priceTypes.length > 0 && (
                <div className="mb-3">
                  <label
                    htmlFor="onec-price-type"
                    className="mb-1.5 block text-sm font-semibold text-foreground"
                  >
                    {t("priceType")}
                  </label>
                  <select
                    id="onec-price-type"
                    value={state.priceTypeKey ?? ""}
                    disabled={savingPrice}
                    onChange={(e) => choosePriceType(e.target.value)}
                    className="h-12 w-full rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-50"
                  >
                    <option value="">{t("priceTypeNone")}</option>
                    {state.priceTypes.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {!state.priceTypeKey && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {t("priceTypeHint")}
                    </p>
                  )}
                </div>
              )}

              {/* «Называет цену и остаток» — только когда нашлось и то и другое:
                  иначе подсказка спорила бы со строками выше. */}
              {state.hasStock && state.hasPrice && (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("connectedHint")}
                </p>
              )}
            </>
          ) : (
            <>
              {broken && (
                <p className="mb-3 text-xs leading-relaxed text-destructive">
                  {t(
                    state.connected && state.lastError === "forbidden" ? "errForbidden" : "errKey",
                  )}
                </p>
              )}
              <form onSubmit={connect} className="flex flex-col gap-2.5">
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={t("addressPh")}
                  aria-label={t("addressPh")}
                  name="onec-base-url"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className={inputCls}
                />
                {/* Имена полей и autoComplete — чтобы браузер не подставил сюда
                    почту и пароль от кабинета: они ушли бы на чужой сервер. */}
                <input
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  placeholder={t("loginPh")}
                  aria-label={t("loginPh")}
                  name="onec-user"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-1p-ignore
                  data-lpignore="true"
                  className={inputCls}
                />
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("passwordPh")}
                  aria-label={t("passwordPh")}
                  name="onec-user-secret"
                  type="password"
                  autoComplete="new-password"
                  data-1p-ignore
                  data-lpignore="true"
                  className={inputCls}
                />
                <button
                  type="submit"
                  disabled={loading || !address.trim() || !login.trim()}
                  className="inline-flex h-12 items-center justify-center gap-2 self-start rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-opacity disabled:opacity-50"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {broken ? t("replace") : t("submit")}
                </button>
              </form>
              {error && (
                <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
                  {error}
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("hint")}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {t("betaNote")}
              </p>
            </>
          )}
        </>
      )}

      {error && working && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
