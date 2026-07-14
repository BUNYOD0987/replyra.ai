import { defineConfig } from "drizzle-kit";
export default defineConfig({
  schema: ["./drizzle/schema.ts", "../auth/auth-schema.ts"],
  dialect: "postgresql",
  out: "./drizzle/migrations",
  dbCredentials: {
    host: process.env.POSTGRES_HOST!,
    port: Number(process.env.POSTGRES_PORT!),
    user: process.env.POSTGRES_USER!,
    password: process.env.POSTGRES_PASSWORD!,
    database: process.env.POSTGRES_DB!,
    ssl: false,
  },
  introspect: {
    casing: "preserve",
  },
});
