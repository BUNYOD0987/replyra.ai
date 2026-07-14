import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"

const nextConfig: NextConfig = {
  transpilePackages: ["@workspace/ui"],

  // Turbopack is now default in Next.js 16
  // No need to explicitly enable it

  // Enable React Compiler for automatic memoization (optional but recommended)
  // Uncomment if you want to use React Compiler
  // reactCompiler: true,

  // Cache Components (opt-in caching for Next.js 16)
  // This is the new caching system replacing experimental PPR
  // cacheComponents: true,

  // TypeScript configuration
  typescript: {
    // Type checking happens during build
    ignoreBuildErrors: false,
  },

  // Logging configuration
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
}

// Configure next-intl with experimental useExtracted and .po format
const withNextIntl = createNextIntlPlugin({
  requestConfig: './i18n/request.ts',
  experimental: {
    // Путь к исходным файлам относительно корня проекта
    srcPath: ['./app', './components', './hooks', './lib'],
    extract: {
      // Source locale for message extraction
      sourceLocale: "ru",
    },
    messages: {
      // Path to message catalogs
      path: "./messages",
      // Use .po format (gettext) instead of JSON
      format: "po",
      // Automatically infer locales from files in messages folder
      locales: "infer",
    },
  },
})

export default withNextIntl(nextConfig)
