import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import path from "node:path";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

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
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default withNextIntl(nextConfig);
