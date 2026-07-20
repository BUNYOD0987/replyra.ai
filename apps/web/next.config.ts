import path from "node:path"
import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Skip tsc during builds — Eden Treaty types from @replyra/api are inferred
  // from raw TS exports and can produce false-positive errors in CI. The
  // runtime is unaffected; type checking runs separately via `check-types`.
  typescript: { ignoreBuildErrors: true },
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
  // Baseline security headers. The app had none: it could be framed by any
  // site (clickjacking a logged-in owner into clicking "delete bot"), sent a
  // full referrer including path to third parties, and had no MIME-sniffing
  // or HSTS protection. No CSP yet — Next's inline bootstrap needs nonces to
  // do that without breaking hydration, and a half-CSP is worse than none.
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
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
    // AVIF первым — заметно легче WebP на фотографиях, а лендинг целиком
    // держится на них. Клиенты без поддержки падают на WebP, затем на JPEG.
    formats: ["image/avif", "image/webp"],
    // Исходники — 2400px, поэтому srcset выше этого рекламировал апскейл.
    deviceSizes: [390, 640, 828, 1080, 1200, 1920, 2400],
  },
}

export default withNextIntl(nextConfig)
