"use client"

import { signIn } from "@/lib/auth-client"
import { useLocale } from "next-intl"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

/**
 * Telegram Mini App: вход тем же аккаунтом, что и на сайте, и переход в
 * полный кабинет (/app) внутри вэб-вью Telegram.
 *
 * Никакой своей авторизации: форма логина — та же, что на сайте (better-auth,
 * signIn.email), кука сессии ставится на общий домен .replyra.flexart.app, и
 * дальше в Telegram работает весь сайт целиком. Залогинился раз — кука живёт
 * неделю, дальше Telegram открывает кабинет сразу.
 */
export default function MiniAppGate() {
  const locale = useLocale()
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(true)

  // Уже залогинен в этом вэб-вью? Сразу в кабинет.
  useEffect(() => {
    let cancelled = false
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"}/api/auth/get-session`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        if (data?.user) {
          router.replace(`/${locale}/app?from=telegram`)
        } else {
          setChecking(false)
        }
      })
      .catch(() => !cancelled && setChecking(false))
    return () => {
      cancelled = true
    }
  }, [locale, router])

  async function submit() {
    if (!email.trim() || !password || busy) return
    setBusy(true)
    setError("")
    try {
      const { error: authError } = await signIn.email({ email: email.trim(), password })
      if (authError) {
        setError("Неверный email или пароль")
        setBusy(false)
        return
      }
      router.replace(`/${locale}/app?from=telegram`)
    } catch {
      setError("Не удалось войти — попробуй ещё раз")
      setBusy(false)
    }
  }

  return (
    <div className="min-h-svh bg-[#0b0e0c] text-white antialiased">
      {checking ? (
        <div className="grid min-h-svh place-items-center">
          <div className="flex items-center gap-2 text-sm text-white/50">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Загрузка…
          </div>
        </div>
      ) : (
        <div className="mx-auto flex min-h-svh max-w-md flex-col justify-center px-5 py-10">
          <div className="mb-8">
            <p className="text-2xl font-extrabold tracking-[-0.02em]">
              replyra<span className="text-brand">.ai</span>
            </p>
            <p className="mt-1 text-sm text-white/60">Кабинет магазина — прямо в Telegram</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
            className="space-y-3"
          >
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="Email"
              autoComplete="username"
              className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/40"
            />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="Пароль"
              autoComplete="current-password"
              className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/40"
            />
            {error ? (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy || !email.trim() || !password}
              className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white transition-opacity hover:brightness-110 disabled:opacity-40"
            >
              {busy ? "Входим…" : "Войти"}
            </button>
            <p className="pt-1 text-center text-xs text-white/40">
              Тот же email и пароль, что и на сайте. Вход запоминается.
            </p>
          </form>
        </div>
      )}
    </div>
  )
}
