import path from "node:path"
import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"
import { LOCALES } from "./src/i18n/locales"
import { legacyHostRedirects } from "./src/lib/legacy-host"
import { notFoundRewrites } from "./src/lib/not-found-rewrites"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The floating Next.js dev badge obscures the landing-page footer on phones;
  // runtime and compile errors remain visible in the terminal/browser console.
  devIndicators: false,
  // Без баннера «x-powered-by: Next.js» на каждом ответе: пользы посетителю
  // ноль, а сканеру — готовая подсказка, под какой стек подбирать атаку.
  poweredByHeader: false,
  // Типы проверяются и здесь, и отдельным прогоном в CI (`bunx turbo
  // check-types`). Раньше тут стоял `ignoreBuildErrors: true` — билд оставался
  // зелёным при красных типах, а ошибка всплывала только в том прогоне, который
  // легко забыть. Причина, по которой его поставили (ложные срабатывания типов
  // Eden Treaty из @replyra/api), больше не воспроизводится: `tsc --noEmit` по
  // apps/web проходит чисто.
  //
  // NEXT_SKIP_TYPECHECK=1 ставит только Dockerfile.web: образ собирается на
  // боевом сервере (2 ядра, 3,7 ГБ на всех), а типы к этому моменту уже
  // проверены дважды — в ship.sh и в CI, без зелёного CI деплой не стартует.
  // Третий прогон tsc там стоил бы гигабайта памяти у соседей.
  typescript: { ignoreBuildErrors: process.env.NEXT_SKIP_TYPECHECK === "1" },
  // Свой сервер (Dockerfile.web): самодостаточная сборка .next/standalone —
  // server.js и только те node_modules, что реально нужны в рантайме. На
  // Vercel переменной нет, и сборка там остаётся прежней.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Monorepo root (where the root bun.lock lives) — tells Next.js where the
  // workspace root is so file tracing & lockfile detection are unambiguous.
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Дев-режим Next печатает КАЖДЫЙ запрос с разбивкой по фазам — включая
  // /manifest.webmanifest и долёты HMR — и дублирует в терминал каждое
  // предупреждение из консоли браузера. На этом фоне настоящая ошибка тонет.
  // По умолчанию держим тишину: видно только ошибки. Полный вывод возвращает
  // NEXT_VERBOSE_LOGS=1 на время отладки.
  logging:
    process.env.NEXT_VERBOSE_LOGS === "1"
      ? { fetches: { fullUrl: true }, browserToTerminal: true }
      : {
          incomingRequests: false,
          serverFunctions: false,
          browserToTerminal: "error",
        },
  // ВРЕМЕННЫЙ прокси к API для бездоменной топологии: браузер ходит только на
  // свой origin (куки first-party — иначе Safari их режет, а lib/auth.ts в
  // кросс-сайт режиме отказывает намеренно), а Vercel проксирует /backend/* на
  // API за Caddy с TLS от sslip.io (см. deploy/Caddyfile). Стоит он ~1.5 с на
  // каждом запросе. NEXT_PUBLIC_API_URL в этой схеме = <origin>/backend.
  //
  // Тумблер по домену: прокси существует ТОЛЬКО пока API живёт под
  // <origin>/backend. Как только задан реальный API-домен
  // (NEXT_PUBLIC_API_URL=https://api.replyra.flexart.app), браузер ходит на
  // него напрямую — first-party остаётся, потому что веб и API поддомены
  // одного flexart.app (COOKIE_DOMAIN=.replyra.flexart.app), — и rewrite сам
  // отключается, мёртвого /backend не остаётся. Один и тот же признак
  // (`.endsWith("/backend")`) использует и серверный server-origin.ts.
  //
  // Адреса, которых нет, — на 404 уровня маршрута, с текстом прямо в HTML
  // (см. lib/not-found-rewrites.ts).
  async rewrites() {
    const notFound = notFoundRewrites(LOCALES)
    const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? ""
    if (!apiUrl.endsWith("/backend")) return notFound
    return [
      ...notFound,
      {
        source: "/backend/:path*",
        destination: `${process.env.BACKEND_ORIGIN ?? "https://62-238-56-253.sslip.io"}/:path*`,
      },
    ]
  },
  // Старый адрес прода (replyra-app.vercel.app) — постоянным редиректом на
  // домен, все пути, включая robots.txt и sitemap.xml (см. lib/legacy-host.ts).
  //
  // Корень кабинета: своей страницы у /{locale}/app нет, и там отдавалась
  // общая 404 сайта — без меню. Ведём на панель. Именно здесь, а не
  // redirect() в page.tsx: кабинет обёрнут в loading.tsx, и редирект со
  // страницы доехал бы уже после стриминга — 200 и переход скриптом.
  // Локали — те же, что в src/i18n/routing.ts.
  async redirects() {
    return [
      ...legacyHostRedirects(),
      {
        source: "/:locale(uz|ru|en)/app",
        destination: "/:locale/app/dashboard",
        permanent: false,
      },
    ]
  },
  // Baseline security headers. The app had none: it could be framed by any
  // site (clickjacking a logged-in owner into clicking "delete bot"), sent a
  // full referrer including path to third parties, and had no MIME-sniffing
  // or HSTS protection.
  //
  // CSP здесь нет намеренно: она зависит от разового nonce и потому живёт в
  // proxy.ts, где собирается на каждый запрос (см. lib/csp.ts). Статический
  // заголовок отсюда её бы перекрыл.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ]
  },
  // next/image на сайте не используется, а оптимизатор /_next/image на своём
  // сервере — это чужие картинки, которые любой посторонний заставит нас качать
  // и перекодировать на двух ядрах рядом с базой (на Vercel этим занимался их
  // сервис). Сам адрес закрыт в deploy/Caddyfile; здесь — чтобы случайный
  // <Image> в будущем отдавал файл как есть, а не включал оптимизатор обратно.
  images: { unoptimized: true },
}

export default withNextIntl(nextConfig)
