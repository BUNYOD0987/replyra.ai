import type { NextConfig } from "next"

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

export default nextConfig
