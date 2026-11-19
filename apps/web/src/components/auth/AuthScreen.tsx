"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import LocaleSegment from "@/components/landing/messenger/LocaleSegment"
import Wordmark from "@/components/layout/Wordmark"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link, routing, useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { signIn, signUp } from "@/lib/auth-client"
import { type AuthError, explainAuthError, waitParts } from "@/lib/auth-errors"
import { nextAfterLogin } from "@/lib/auth-redirect"
import { TELEGRAM_URL } from "@/lib/contacts"
import { cn } from "@/lib/utils"
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { type FormEvent, useEffect, useRef, useState } from "react"

type Mode = "login" | "signup"
type Field = "name" | "email" | "password"
type Alert = Extract<AuthError, { kind: "alert" }>

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** Потолок длины пароля — как maxPasswordLength в apps/api/src/lib/auth.ts. */
const PASSWORD_MAX = 100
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
 *
 * signupsOpen — ответ API (lib/signups.ts). Пока регистрация закрыта, вместо
 * формы регистрации — объяснение и Telegram, а «Нет аккаунта?» на входе ведёт
 * туда же: раньше человек заполнял форму и узнавал о закрытии после отправки.
 */
export default function AuthScreen({
  mode,
  signupsOpen = true,
}: { mode: Mode; signupsOpen?: boolean }) {
  const t = useTranslations("auth")
  const tc = useTranslations("common")
  const router = useRouter()
  const signup = mode === "signup"
  // Приглашение (/signup?invite=…) открывает форму, даже когда регистрация
  // закрыта. null — ещё проверяем: показываем «закрыто», а не мигаем формой.
  const [invite, setInvite] = useState<{ code: string; email: string | null } | null>(null)
  const closed = signup && !signupsOpen && !invite

  const [showPw, setShowPw] = useState(false)
  const [caps, setCaps] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Alert | null>(null)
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
    const code = params.get("invite")
    params.delete("invite")
    if (signup && code) {
      api.auth
        .invite({ code })
        .get()
        .then(({ data }) => {
          if (!data || !("valid" in data) || !data.valid) return
          const bound = data.email
          setInvite({ code, email: bound })
          // Приглашение на конкретный адрес — подставляем, вводить не нужно.
          if (bound) {
            setTimeout(() => {
              if (emailRef.current) emailRef.current.value = bound
            })
          }
        })
        .catch(() => {})
    }
    const rest = params.toString()
    setSearch(rest ? `?${rest}` : "")
    // Фокус сразу в поле — только с мышью: на телефоне он открыл бы клавиатуру
    // поверх заголовка, человек не успел бы понять, куда попал.
    if (matchMedia("(min-width: 1024px) and (pointer: fine)").matches) {
      first.current?.focus({ preventScroll: true })
    }
  }, [signup])

  function clear(e: FormEvent<HTMLFormElement>) {
    if (error) setError(null)
    const field = (e.target as HTMLInputElement).name as Field
    if (bad[field]) setBad(({ [field]: _, ...rest }) => rest)
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // После await у события currentTarget уже null — форму держим сами.
    const form = e.currentTarget
    const f = new FormData(form)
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
    // API не примет пароль длиннее maxPasswordLength — говорим до отправки,
    // а не «неверный email или пароль» после неё.
    if (signup && password.length > PASSWORD_MAX) wrong.password = t("fieldErrors.passwordLong")
    if (!signup && !password) wrong.password = t("fieldErrors.passwordEmpty")
    setError(null)
    setBad(wrong)
    const firstBad = (["name", "email", "password"] as const).find((k) => wrong[k])
    if (firstBad) {
      form.querySelector<HTMLInputElement>(`[name="${firstBad}"]`)?.focus()
      return
    }
    setEmail(email)

    setBusy(true)
    setError(null)
    try {
      const { error: err } = signup
        ? await signUp.email(
            { name, email, password },
            invite ? { headers: { "x-signup-invite": invite.code } } : undefined,
          )
        : await signIn.email({ email, password })
      if (err) {
        const why = explainAuthError(err, mode)
        if (why.kind === "field") {
          setBad({ [why.field]: t(`fieldErrors.${why.message}`) })
          form.querySelector<HTMLInputElement>(`[name="${why.field}"]`)?.focus()
        } else {
          setError(why)
        }
        setBusy(false)
        return
      }
      // Один переход. router.refresh() добавлял второй RSC-рендер дашборда —
      // лишний межконтинентальный round-trip на каждом входе. nextAfterLogin
      // отсекает open-redirect, снимает чужой префикс локали (язык — тот, что
      // выбран на форме) и падает на /app/dashboard.
      router.push(
        nextAfterLogin(new URLSearchParams(window.location.search).get("next"), routing.locales),
      )
    } catch {
      setError({ kind: "alert", key: "network" })
      setBusy(false)
    }
  }

  /** «через 30 секунд» / «через 2 минуты» — срок из ответа API (lib/auth-errors.ts). */
  function waitText(seconds: number) {
    const { unit, count } = waitParts(seconds)
    return t(`wait.${unit}`, { count })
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
          {closed ? (
            <ClosedSignup search={search} />
          ) : (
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
                  {error.waitSeconds !== undefined
                    ? t(`errors.${error.key}`, { wait: waitText(error.waitSeconds) })
                    : t(`errors.${error.key}`)}
                  {/* Причина бана — свободный текст владельца платформы, без перевода. */}
                  {error.detail ? ` ${error.detail}` : null}
                  {/* Закрытие сайт обычно знает заранее и формы не показывает; сюда
                    доходит, если флаг включили, пока страница была открыта. */}
                  {error.key === "signup_closed" && (
                    <a
                      href={TELEGRAM_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 block font-bold text-foreground underline underline-offset-2"
                    >
                      {t("closed.cta")}
                    </a>
                  )}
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
                {signupsOpen || signup ? (
                  <Link
                    href={`${signup ? "/login" : "/signup"}${search}`}
                    className="inline-flex min-h-11 items-center font-bold text-link hover:underline"
                  >
                    {signup ? t("loginLink") : t("signupLink")}
                  </Link>
                ) : (
                  <a
                    href={TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-bold text-link hover:underline"
                  >
                    {t("closed.requestLink")}
                  </a>
                )}
              </p>

              {signup && (
                <p className="text-center text-[13px] leading-normal text-muted-foreground">
                  {agree}
                </p>
              )}
            </form>
          )}
        </div>
      </div>

      <aside className="hidden flex-col justify-center gap-6 border-l border-border bg-card p-12 lg:flex">
        <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <span className="size-2 rounded-full bg-online shadow-[0_0_0_4px_var(--online-soft)]" />
          {t("panelStatus")}
        </div>
        <h2 className="max-w-[440px] text-[30px] leading-[1.12] font-extrabold tracking-[-0.025em] text-balance">
          {closed ? t("closed.panelTitle") : signup ? t("panelTitleSignup") : t("panelTitleLogin")}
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

/**
 * Регистрация закрыта (SIGNUPS_CLOSED на API): вместо формы — что происходит и
 * куда идти. Раньше здесь была обычная форма, и отказ человек получал только
 * после того, как ввёл имя, почту и пароль, — без контакта, в тупике.
 */
function ClosedSignup({ search }: { search: string }) {
  const t = useTranslations("auth")
  return (
    <div className="flex w-full max-w-[440px] flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-balance lg:text-4xl">
          {t("closed.title")}
        </h1>
        <p className="text-[15px] leading-relaxed text-muted-foreground lg:text-base">
          {t("closed.lead")}
        </p>
      </div>
      <Button asChild size="lg" className="w-full">
        <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
          {t("closed.cta")}
          <ArrowRight className="size-[18px]" />
        </a>
      </Button>
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[15px] text-muted-foreground">
        {t("haveAccount")}
        <Link
          href={`/login${search}`}
          className="inline-flex min-h-11 items-center font-bold text-link hover:underline"
        >
          {t("loginLink")}
        </Link>
      </p>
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
