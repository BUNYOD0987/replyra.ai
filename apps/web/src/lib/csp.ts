/**
 * Content-Security-Policy для веба.
 *
 * До этого CSP не было вообще: заголовков стояло пять, и все они закрывали
 * что-то одно (фрейминг, MIME-снифинг, реферер), а «откуда странице можно
 * грузить код» не ограничивал никто. Инъекция `<script src="//чужой.host">`
 * в кабинете с чужими диалогами и токенами каналов ничем не отбивалась.
 *
 * Политика построена на nonce: Next в App Router отдаёт свой bootstrap и
 * поток RSC инлайновыми `<script>`, и разрешить их можно либо разовым
 * nonce, либо 'unsafe-inline' — то есть отдав ровно то, от чего защищаемся.
 * Nonce генерируется на каждый запрос в proxy.ts.
 *
 * 'strict-dynamic' здесь обязателен: со своим nonce Next грузит остальные
 * чанки уже из скрипта, и без него браузер зарубил бы их как «источник не
 * перечислен». При 'strict-dynamic' список источников (в том числе 'self')
 * для скриптов игнорируется — доверие идёт только от nonce и дальше по
 * цепочке загрузок.
 */

/**
 * Origin API как источник для connect-src — или пусто, если API живёт на
 * нашем же origin (тогда его покрывает 'self'). Кривой URL не должен ронять
 * ответ страницы: в этом случае молча возвращаем пусто, и работает 'self'.
 */
function apiConnectSrc(apiUrl: string | undefined): string[] {
  if (!apiUrl) return []
  try {
    return [new URL(apiUrl).origin]
  } catch {
    return []
  }
}

export function buildCsp({
  nonce,
  dev,
  apiUrl,
  path,
}: { nonce: string; dev: boolean; apiUrl?: string; path?: string }): string {
  const apiOrigin = apiConnectSrc(apiUrl)
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'unsafe-eval' — только в деве: на нём держится HMR Turbopack.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    // Стили инлайновые осознанно. В разметке лендинга 21 атрибут style=""
    // (позиции сцен ночной анимации), а Next добавляет свои inline-стили для
    // шрифтов. Nonce на стили Next не проставляет, а хеши пришлось бы
    // пересчитывать на каждую правку CSS. XSS через style опаснее всего в
    // связке с внешними ресурсами — их закрывают остальные директивы.
    "style-src": ["'self'", "'unsafe-inline'"],
    // data: — inline-SVG иконки; blob: — превью загружаемых файлов в базе
    // знаний. apiOrigin — фото AI-студии отдаются API по чужому origin.
    "img-src": ["'self'", "data:", "blob:", ...apiOrigin],
    "font-src": ["'self'", "data:"],
    // Сегодня API отвечает с нашего же origin через rewrite /backend/*, и
    // 'self' его покрывает. Но next.config.ts прямо предусматривает переезд:
    // как только куплен домен и NEXT_PUBLIC_API_URL станет
    // https://api.replyra.ai, прокси выключится, браузер пойдёт на чужой
    // origin — и жёстко зашитый 'self' обрубил бы КАЖДЫЙ запрос кабинета.
    // Поэтому источник берём из той же переменной, что и сам клиент.
    "connect-src": ["'self'", ...apiOrigin, ...(dev ? ["ws:", "http://localhost:3002"] : [])],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    // https: — готовые ролики AI-студии лежат на CDN провайдера (Kie),
    // адрес заранее не известен.
    "media-src": ["'self'", "https:", ...apiOrigin],
    // Плагинов на сайте нет, а <object>/<embed> — классический обход CSP.
    "object-src": ["'none'"],
    // Без этого инъекция <base href="//чужой.host"> уводит все относительные
    // ссылки и подгрузки на чужой хост, и никакой другой заголовок не мешает.
    "base-uri": ["'self'"],
    // Форму, вставленную инъекцией, нельзя отправить на чужой приём.
    "form-action": ["'self'"],
    // То же, что X-Frame-Options: DENY, но понятным современным браузерам.
    // Исключение — Mini App (Telegram): бот магазина открывает кабинет
    // владельца в своём вэб-вью, страницу встраивает web.telegram.org.
    "frame-ancestors": path?.includes("/miniapp")
      ? ["https://web.telegram.org", "https://*.telegram.org"]
      : ["'none'"],
  }

  return Object.entries(directives)
    .map(([key, values]) => `${key} ${values.join(" ")}`)
    .join("; ")
}

/** Одноразовый nonce запроса — base64, как требует CSP. */
export function makeNonce(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
}
