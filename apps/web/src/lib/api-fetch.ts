/**
 * fetch для браузерного клиента API (lib/api.ts) — с таймаутом и сигналом
 * «сессия кончилась». Чистый модуль: без Next и без window, тестируется
 * `bun test`.
 *
 * Таймаут. У Eden его нет: повисший запрос (мобильная сеть, API под
 * нагрузкой) держал кнопку «Сохранить» со спиннером бесконечно, без ошибки.
 * Теперь через `timeoutMs` запрос обрывается, Eden превращает обрыв в ошибку
 * (status 503), и форма показывает своё «не получилось — попробуйте ещё раз»,
 * как при обрыве сети. Отсчёт — до заголовков ответа: тело JSON маленькое, а
 * поток (text/event-stream) обрывать нельзя. Без таймаута — загрузка файлов
 * (FormData: на медленном канале она законно идёт дольше) и запросы, где
 * вызывающий сам передал свой signal.
 *
 * 401. Единственный источник 401 в API — макрос auth (сессии нет или она
 * протухла). Формы на него отвечали «попробуйте ещё раз», хотя повтор
 * бесполезен; теперь каждый такой ответ зовёт `onUnauthorized`, и кабинет
 * говорит человеку, что надо войти снова.
 */
export const API_TIMEOUT_MS = 20_000

export function createApiFetch({
  timeoutMs = API_TIMEOUT_MS,
  onUnauthorized,
  fetchImpl = fetch,
}: {
  timeoutMs?: number
  onUnauthorized?: () => void
  fetchImpl?: typeof fetch
}): typeof fetch {
  const apiFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const unbounded = init?.body instanceof FormData || init?.signal != null
    let res: Response
    if (unbounded) {
      res = await fetchImpl(input, init)
    } else {
      const controller = new AbortController()
      const timer = setTimeout(
        () => controller.abort(new DOMException("API request timed out", "TimeoutError")),
        timeoutMs,
      )
      try {
        res = await fetchImpl(input, { ...init, signal: controller.signal })
      } finally {
        clearTimeout(timer)
      }
    }
    if (res.status === 401) onUnauthorized?.()
    return res
  }
  return apiFetch as typeof fetch
}
