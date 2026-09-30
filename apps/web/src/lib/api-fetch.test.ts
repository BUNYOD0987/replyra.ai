import { afterAll, expect, test } from "bun:test"
import { treaty } from "@elysiajs/eden"
import { createApiFetch } from "./api-fetch"

// Сервер, который на /hang не отвечает никогда, на /401 — как макрос auth.
const server = Bun.serve({
  port: 0,
  idleTimeout: 30,
  fetch(req) {
    const { pathname } = new URL(req.url)
    if (pathname === "/hang") return new Promise<Response>(() => {})
    if (pathname === "/401") return Response.json({ error: "unauthorized" }, { status: 401 })
    return Response.json({ ok: true })
  },
})
afterAll(() => server.stop(true))
const base = `http://localhost:${server.port}`

test("повисший запрос обрывается по таймауту, а не крутит спиннер вечно", async () => {
  const apiFetch = createApiFetch({ timeoutMs: 100 })
  const started = Date.now()
  const err = await apiFetch(`${base}/hang`).catch((e: unknown) => e)
  expect((err as DOMException).name).toBe("TimeoutError")
  expect(Date.now() - started).toBeLessThan(2000)
})

test("Eden превращает таймаут в обычную ошибку — формы показывают свою", async () => {
  // Тестовому серверу типы маршрутов не нужны — описываем единственный вызов.
  const client = treaty(base, { fetcher: createApiFetch({ timeoutMs: 100 }) }) as unknown as {
    hang: { get: () => Promise<{ data: unknown; error: { status: number } | null }> }
  }
  const { data, error } = await client.hang.get()
  expect(data).toBeNull()
  expect(error?.status).toBe(503)
})

test("ответ до таймаута не трогаем, таймер снимается", async () => {
  const apiFetch = createApiFetch({ timeoutMs: 100 })
  const res = await apiFetch(`${base}/ok`)
  expect(await res.json()).toEqual({ ok: true })
  // Тело читается и после истечения таймаута: отсчёт идёт только до заголовков.
  const late = await apiFetch(`${base}/ok`)
  await Bun.sleep(150)
  expect(await late.json()).toEqual({ ok: true })
})

test("401 сообщает о протухшей сессии, другие ответы — нет", async () => {
  let calls = 0
  const apiFetch = createApiFetch({ onUnauthorized: () => calls++ })
  expect((await apiFetch(`${base}/401`)).status).toBe(401)
  expect(calls).toBe(1)
  await apiFetch(`${base}/ok`)
  expect(calls).toBe(1)
})

test("загрузка файла и запрос со своим сигналом — без таймаута", async () => {
  let seen: AbortSignal | null | undefined
  const fetchImpl = (async (_: RequestInfo | URL, init?: RequestInit) => {
    seen = init?.signal
    return new Response("{}")
  }) as typeof fetch
  const apiFetch = createApiFetch({ timeoutMs: 100, fetchImpl })

  await apiFetch(`${base}/upload`, { method: "POST", body: new FormData() })
  expect(seen).toBeUndefined()

  const own = new AbortController()
  await apiFetch(`${base}/ok`, { signal: own.signal })
  expect(seen).toBe(own.signal)

  await apiFetch(`${base}/ok`)
  expect(seen).toBeInstanceOf(AbortSignal)
})
