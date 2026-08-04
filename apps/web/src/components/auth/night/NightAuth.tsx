"use client"

import { usePathname, useRouter } from "@/i18n/routing"
import { signIn, signUp } from "@/lib/auth-client"
import { safeNextPath } from "@/lib/auth-redirect"
import { useEffect, useRef } from "react"
import { nightAuthHtml } from "./night-auth-html"
import { initNightAuth } from "./night-auth-runtime"

/**
 * Вход и регистрация в языке «Одной ночи» — порт выбранного концепта.
 * Слева ночной Ташкент с живыми часами, справа форма на звёздном небе.
 * Вся сцена — из night-auth-runtime; здесь только настоящая авторизация
 * (better-auth) и навигация в кабинет.
 */
export default function NightAuth({
  locale,
  mode,
  fontClass,
}: {
  locale: string
  mode: "login" | "signup"
  fontClass: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (!ref.current) return
    return initNightAuth(ref.current, {
      locale,
      mode,
      submit: async (m, data) => {
        try {
          const { error } =
            m === "signup"
              ? await signUp.email({ name: data.name, email: data.email, password: data.password })
              : await signIn.email({ email: data.email, password: data.password })
          if (error) {
            // Бан прилетает уже ПОСЛЕ проверки пароля (хук session.create.before
            // на API), поэтому причину видит только тот, кто ввёл верный
            // пароль, — сам владелец. Текст написан человеком и переводу не
            // подлежит, отдаём его отдельным полем.
            if ((error.code ?? "").toUpperCase() === "USER_BANNED") {
              return { key: "banned" as const, detail: error.message ?? "" }
            }
            // 429 приходит без внятного code — ловим по статусу (лимит 5 входов/мин).
            if (error.status === 429) return "rate_limit"
            const code = (error.code ?? "").toUpperCase()
            if (code.includes("ALREADY") || code.includes("EXIST")) return "email_taken"
            if (
              code.includes("INVALID_EMAIL_OR_PASSWORD") ||
              code.includes("CREDENTIAL") ||
              code.includes("PASSWORD")
            )
              return "invalid_credentials"
            return "generic"
          }
          // Один переход. router.refresh() здесь добавлял ВТОРОЙ RSC-рендер
          // дашборда: push-запрос отменялся (ERR_ABORTED), но сервер успевал
          // отработать — лишний межконтинентальный round-trip + второй раунд
          // префетчей на каждом входе. push сам рендерит (app)-layout с новой cookie.
          //
          // Deep-link: прокси (src/proxy.ts) кладёт исходный путь в ?next= при
          // редиректе неавторизованного. safeNextPath валидирует от open-redirect
          // и падает на /app/dashboard, если next пуст/чужой. next — без локали
          // (proxy срезает), next-intl router добавит её сам.
          const next = safeNextPath(new URLSearchParams(window.location.search).get("next"))
          router.push(next)
          return null
        } catch {
          return "network"
        }
      },
      // Переключение формы — на месте, URL не трогаем: Next перехватывает
      // history.replaceState и перерисовывал бы страницу, затирая переключение.
      // Прямые /login и /signup работают через проп mode.
      //
      // А вот смена ЯЗЫКА — настоящая навигация. Перевод на месте оставлял
      // адрес, заголовок вкладки и ссылки в прежней локали: выбрав English,
      // человек соглашался с «публичной офертой», ведущей на узбекскую
      // страницу. ?next= сохраняем — иначе после входа терялся deep-link,
      // ради которого человека сюда и отправили.
      onLocale: (next: string) => {
        const search = window.location.search
        router.replace(`${pathname}${search}`, { locale: next as "uz" | "ru" | "en" })
      },
    })
  }, [locale, mode, router, pathname])

  return (
    <div
      ref={ref}
      className={`auth-night ${fontClass}`}
      // Статичная строка из night-auth-html.ts (наш генератор), не пользовательский ввод.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: разметка — наша константа из генератора
      dangerouslySetInnerHTML={{ __html: nightAuthHtml(locale, mode) }}
    />
  )
}
