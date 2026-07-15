import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  // Externalize third-party deps (resolved from node_modules at runtime).
  // Bundling them into ESM breaks on CJS internals — e.g. ai → @vercel/oidc
  // does require("path"). All are direct deps of this package so they resolve.
  external: [
    "bullmq",
    "ioredis",
    "undici",
    "unpdf",
    "ai",
    "drizzle-orm",
    "postgres",
    "grammy",
  ],
  // Inline the workspace @replyra/* packages — they export raw TS sources that
  // Node can't run from dist, so they must be compiled into the bundle.
  noExternal: [/^@replyra\//],
});
