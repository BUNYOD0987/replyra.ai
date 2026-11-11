/**
 * Страница чата заведения: /c/<ключ виджета>. На неё ведёт QR-табличка, когда
 * у заведения нет Telegram-бота: гость сканирует код и пишет агенту прямо в
 * браузере, без установки чего-либо.
 *
 * Отдаётся готовым HTML, а не страницей React: здесь нужен ровно один скрипт —
 * тот же виджет, что владелец вставляет на свой сайт, только на весь экран
 * (data-mode="page"). Ни шапки, ни имени платформы: гость видит название
 * заведения из настроек виджета.
 *
 * Маршрут исключён из proxy.ts (нет языка в адресе), поэтому CSP ставит сам —
 * уже общей: скрипту разрешён только адрес API, сети — тоже.
 */

/** Ключ виджета — то, что печатает кабинет; всё остальное заведомо не он. */
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/

const escapeAttr = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  if (!KEY_RE.test(key)) return new Response("Not found", { status: 404 })

  const api = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002").replace(/\/$/, "")
  // Относительный адрес API (/backend за прокси) — тот же origin, что у сайта.
  const apiOrigin = /^https?:\/\//.test(api) ? new URL(api).origin : "'self'"
  const fromQr = new URL(request.url).searchParams.get("s") === "qr"

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Chat</title>
<style>html,body{margin:0;height:100%;background:#fafafa}@media (prefers-color-scheme:dark){html,body{background:#101010}}</style>
</head>
<body>
<script src="${escapeAttr(api)}/widget/embed.js" data-key="${escapeAttr(key)}" data-mode="page"${fromQr ? ' data-source="qr"' : ""}></script>
</body>
</html>`

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": [
        "default-src 'none'",
        `script-src ${apiOrigin}`,
        // Виджет рисует себя в shadow DOM и кладёт туда свой <style>.
        "style-src 'unsafe-inline'",
        `connect-src ${apiOrigin}`,
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin",
    },
  })
}
