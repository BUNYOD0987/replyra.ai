import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node22",
  clean: true,
  // Native/heavy deps stay external — resolved from node_modules in prod.
  external: ["bullmq", "ioredis"],
  // Workspace packages export TS sources (exports: "./src/index.ts"); tsup
  // leaves `dependencies` external by default, so `node dist` would fail on a
  // raw TS import. noExternal inlines @linza/* into the bundle.
  noExternal: [/^@linza\//],
});
