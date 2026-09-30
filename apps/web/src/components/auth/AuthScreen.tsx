"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import LocaleSegment from "@/components/landing/messenger/LocaleSegment"
import Wordmark from "@/components/layout/Wordmark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link, useRouter } from "@/i18n/routing"
import { signIn, signUp } from "@/lib/auth-client"
import { safeNextPath } from "@/lib/auth-redirect"
import { TELEGRAM_URL } from "@/lib/contacts"
import { cn } from "@/lib/utils"
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { type FormEvent, useEffect, useRef, useState } from "react"

type Mode = "login" | "signup"
type ErrorKey =
  | "invalid_credentials"
  | "email_taken"
  | "rate_limit"
  | "network"
  | "banned"
  | "signup_closed"
  | "generic"
type Field = "name" | "email" | "password"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** Разделитель для ссылок внутри перевода: в сообщениях нет разметки (см. check-i18n-parity). */
const MARK = "⁣"

/**
 * Вход и регистрация в стиле «Мессенджера»: слева форма, справа живой пример
 * того, что агент делает, пока владелец входит. На телефоне — только форма.
 *
 * Логика перенесена из прежней «ночной» страницы без изменений:
 * - ошибки better-auth разложены по причинам (бан, лимит попыток, занятый
 *   email, неверный пароль, сеть), а не одним «что-то пошло не так»;
 * - после входа один router.push по ?next= — deep-link, ради которого человека
 *   сюда отправил proxy.ts, не теряется.
 */
export default function AuthScreen({ mode }: { mode: Mode }) {
  const t = useTranslations("auth")
  const tc = useTranslations("common")
  const router = useRouter()
  const signup = mode === "signup"

  const [showPw, setShowPw] = useState(false)
  const [caps, setCaps] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ key: ErrorKey; detail?: string } | null>(null)
  // Ошибка — под своим полем и своими словами. Раньше любое неверное поле
  // давало одно общее «Неверные данные» над кнопкой, и человек угадывал, что
  // не так: пустое имя, опечатка в почте или короткий пароль.
  const [bad, setBad] = useState<Partial<Record<Field, string>>>({})
  const [email, setEmail] = useState("")
  // Строка запроса (?next=) переезжает в ссылку «Войти ⇄ Зарегистрироваться».
  // Читаем после монтирования: useSearchParams увёл бы страницу в клиентский рендер.
  const [search, setSearch] = useState("")
  const first = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    // «Войти с этим email» из регистрации: почта уже набрана, осталось ввести пароль.
    const presetEmail = params.get("email")
    if (presetEmail && emailRef.current) emailRef.current.value = presetEmail
    params.delete("email")
    const rest = params.toString()
    setSearch(rest ? `?${rest}` : "")
    // Фокус сразу в поле — только с мышью: на телефоне он открыл бы клавиатуру
    // поверх заголовка, человек не успел бы понять, куда попал.
    if (matchMedia("(min-width: 1024px) and (pointer: fine)").matches) {
      first.current?.focus({ preventScroll: true })
    }
  }, [])

  function clear(e: FormEvent<HTMLFormElement>) {
    if (error) setError(null)
    const field = (e.target as HTMLInputElement).name as Field
    if (bad[field]) setBad(({ [field]: _, ...rest }) => rest)
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const name = String(f.get("name") ?? "").trim()
    const email = String(f.get("email") ?? "").trim()
    const password = String(f.get("password") ?? "")

    const wrong: Partial<Record<Field, string>> = {}
    if (signup && name.length < 2) wrong.name = t("fieldErrors.name")
    if (!email) wrong.email = t("fieldErrors.emailEmpty")
    else if (!EMAIL_RE.test(email)) wrong.email = t("fieldErrors.emailInvalid")
    if (signup && password.length < 8) {
      wrong.password = password
        ? t("fieldErrors.passwordShort", { count: 8 - password.length })
        : t("fieldErrors.passwordNew")
    }
    if (!signup && !password) wrong.password = t("fieldErrors.passwordEmpty")
    setError(null)
    setBad(wrong)
    const firstBad = (["name", "email", "password"] as const).find((k) => wrong[k])
    if (firstBad) {
      e.currentTarget.querySelector<HTMLInputElement>(`[name="${firstBad}"]`)?.focus()
      return
    }
    setEmail(email)

    setBusy(true)
    setError(null)
    try {
      const { error: err } = signup
        ? await signUp.email({ name, email, password })
        : await signIn.email({ email, password })
      if (err) {
        setError(explain(err))
        setBusy(false)
        return
      }
      // Один переход. router.refresh() добавлял второй RSC-рендер дашборда —
      // лишний межконтинентальный round-trip на каждом входе. safeNextPath
      // отсекает open-redirect и падает на /app/dashboard.
      router.push(safeNextPath(new URLSearchParams(window.location.search).get("next")))
    } catch {
      setError({ key: "network" })
      setBusy(false)
    }
  }

  const agree = t("agree", { terms: `${MARK}terms${MARK}`, privacy: `${MARK}privacy${MARK}` })
    .split(MARK)
    .map((part, i) =>
      i % 2 === 1 ? (
        <Link
          key={part}
          href={part === "terms" ? "/terms" : "/privacy"}
          className="text-link underline underline-offset-2 hover:text-foreground"
        >
          {t(part === "terms" ? "agreeTerms" : "agreePrivacy")}
        </Link>
      ) : (
        part
      ),
    )

  return (
    <div className="grid grid-cols-1 min-h-dvh bg-background text-foreground lg:grid-cols-[minmax(0,1fr)_minmax(0,620px)]">
      <div className="flex flex-col px-5 pt-4 pb-10 sm:px-8 lg:px-14 lg:pt-8">
        <div className="flex h-11 items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Replyra"
            className="inline-flex h-11 items-center text-[19px] lg:text-xl"
          >
            <Wordmark />
          </Link>
          <LocaleSegment />
        </div>

        <div className="flex flex-1 justify-center pt-14 lg:items-center lg:pt-0">
          <form
            method="post"
            noValidate
            onSubmit={onSubmit}
            onInput={clear}
            className="flex w-full max-w-[440px] flex-col gap-5"
          >
            <div className="flex flex-col gap-2">
              <h1 className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-balance lg:text-4xl">
                {signup ? t("signupTitle") : t("loginTitle")}
              </h1>
              <p className="text-[15px] text-muted-foreground lg:text-base">
                {signup ? t("signupSubtitle") : t("loginLead")}
              </p>
            </div>

            {signup && (
              <FieldBox id="auth-name" label={t("name")} error={bad.name}>
                <Input
                  ref={first}
                  id="auth-name"
                  name="name"
                  autoComplete="name"
                  spellCheck={false}
                  placeholder={t("namePlaceholder")}
                  aria-invalid={bad.name ? true : undefined}
                  aria-describedby={bad.name ? "auth-name-err" : undefined}
                />
              </FieldBox>
            )}

            <FieldBox id="auth-email" label={t("email")} error={bad.email}>
              <Input
                ref={(el) => {
                  emailRef.current = el
                  if (!signup) first.current = el
                }}
                id="auth-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={t("emailPlaceholder")}
                aria-invalid={bad.email ? true : undefined}
                aria-describedby={bad.email ? "auth-email-err" : undefined}
              />
            </FieldBox>

            <FieldBox
              id="auth-password"
              label={t("password")}
              hint={signup ? t("passwordHint") : undefined}
              error={bad.password}
            >
              <div className="relative">
                <Input
                  id="auth-password"
                  name="password"
                  type={showPw ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  enterKeyHint="go"
                  placeholder={t("passwordPlaceholder")}
                  aria-invalid={bad.password ? true : undefined}
                  aria-describedby={
                    [bad.password && "auth-password-err", caps && "auth-caps"]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  className="pr-14"
                  onKeyDown={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)}
                  onKeyUp={(e) => setCaps(e.getModifierState?.("CapsLock") ?? false)}
                  onBlur={() => setCaps(false)}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-pressed={showPw}
                  aria-label={showPw ? tc("hidePassword") : tc("showPassword")}
                  className="absolute top-1 right-1 flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
                >
                  {showPw ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              </div>
              {caps && (
                <span id="auth-caps" className="text-[13px] font-semibold text-foreground/80">
                  {t("capsLock")}
                </span>
              )}
            </FieldBox>

            {!signup && (
              // Сброса пароля по почте в продукте нет (ни SMTP, ни домена для
              // отправителя). Живой канал поддержки лучше тупика без подсказки.
              // py-3 при отрицательных полях: цель касания 44 px, вёрстка та же.
              <a
                href={TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="-mt-4 -mb-3 w-fit py-3 text-sm font-semibold text-link hover:underline"
              >
                {t("forgot")}
              </a>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-[14px] bg-destructive/[0.08] px-3.5 py-3 text-sm leading-normal font-medium text-destructive"
              >
                {t(`errors.${error.key}`)}
                {/* Причина бана — свободный текст владельца платформы, без перевода. */}
                {error.detail ? ` ${error.detail}` : null}
                {error.key === "email_taken" && (
                  <Link
                    href={`/login?email=${encodeURIComponent(email)}`}
                    className="mt-1.5 block font-bold text-foreground underline underline-offset-2"
                  >
                    {t("fieldErrors.loginInstead")}
                  </Link>
                )}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={busy} aria-busy={busy}>
              {busy ? (
                <Loader2 className="size-5 animate-spin" aria-hidden />
              ) : (
                <>
                  {signup ? t("signupBtn") : t("loginBtn")}
                  <ArrowRight className="size-[18px]" />
                </>
              )}
            </Button>

            <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[15px] text-muted-foreground">
              {signup ? t("haveAccount") : t("noAccount")}
              <Link
                href={`${signup ? "/login" : "/signup"}${search}`}
                className="inline-flex min-h-11 items-center font-bold text-link hover:underline"
              >
                {signup ? t("loginLink") : t("signupLink")}
              </Link>
            </p>

            {signup && (
              <p className="text-center text-[13px] leading-normal text-muted-foreground">
                {agree}
              </p>
            )}
          </form>
        </div>
      </div>

      <aside className="hidden flex-col justify-center gap-6 border-l border-border bg-card p-12 lg:flex">
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <span className="size-2 rounded-full bg-online shadow-[0_0_0_4px_var(--online-soft)]" />
          {t("panelStatus")}
        </div>
        <h2 className="max-w-[440px] text-[30px] leading-[1.12] font-extrabold tracking-[-0.025em] text-balance">
          {signup ? t("panelTitleSignup") : t("panelTitleLogin")}
        </h2>
        <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-background p-5">
          <ChatBubble from="customer" meta="22:04" size="sm" className="[&>p]:text-[15px]">
            {t("panelQ")}
          </ChatBubble>
          <ChatBubble
            from="agent"
            meta={`22:04 · ${t("panelSource")}`}
            size="sm"
            className="[&>p]:text-[15px]"
          >
            {t("panelA")}
          </ChatBubble>
        </div>
      </aside>
    </div>
  )
}

function FieldBox({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="flex items-baseline justify-between gap-3 text-[13px] font-semibold text-foreground/80"
      >
        {label}
        {hint && <span className="font-medium text-muted-foreground">{hint}</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-err`} className="text-[13px] leading-snug font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** Ошибка better-auth → понятная причина для человека. */
function explain(err: { code?: string; status?: number; message?: string }): {
  key: ErrorKey
  detail?: string
} {
  const code = (err.code ?? "").toUpperCase()
  // Бан прилетает уже после проверки пароля (хук session.create.before на
  // API), поэтому причину видит только тот, кто ввёл верный пароль, — сам
  // владелец аккаунта.
  if (code === "USER_BANNED") return { key: "banned", detail: err.message ?? "" }
  // Раньше проверки на PASSWORD ниже: код EMAIL_PASSWORD_SIGN_UP_DISABLED
  // иначе превратился бы в «неверный email или пароль».
  if (code === "EMAIL_PASSWORD_SIGN_UP_DISABLED") return { key: "signup_closed" }
  // 429 приходит без внятного code — ловим по статусу (лимит 5 входов в минуту).
  if (err.status === 429) return { key: "rate_limit" }
  if (code.includes("ALREADY") || code.includes("EXIST")) return { key: "email_taken" }
  if (
    code.includes("INVALID_EMAIL_OR_PASSWORD") ||
    code.includes("CREDENTIAL") ||
    code.includes("PASSWORD")
  )
    return { key: "invalid_credentials" }
  return { key: "generic" }
}
