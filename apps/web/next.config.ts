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
