import { defineConfig } from "drizzle-kit";

export default defineConfig({
  // Temporary: schema lives in apps/web until Phase 1 extracts it into packages/db
  schema: "./apps/web/src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
