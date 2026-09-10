"use client"

import { useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/**
 * Вошёл ли посетитель — один запрос на всю страницу.
 *
 * Сессионная кука HttpOnly, из JS её не видно, поэтому спрашиваем get-session
 * у API. Шапке и липкой кнопке ответ нужен обоим; без общего промиса каждый
 * компонент дёргал бы API сам. Сбой или отсутствие сессии — гостевой вариант.
 */
let pending: Promise<boolean> | null = null

function check(): Promise<boolean> {
  pending ??= fetch(`${API}/api/auth/get-session`, { credentials: "include" })
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => Boolean(s?.user))
    .catch(() => false)
  return pending
}

export function useAuthed(): boolean {
  const [authed, setAuthed] = useState(false)
  useEffect(() => {
    let alive = true
    check().then((v) => alive && setAuthed(v))
    return () => {
      alive = false
    }
  }, [])
  return authed
}
