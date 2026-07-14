import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { getDb } from "@workspace/db";
import * as schema from "./auth-schema";
import { ac, roles } from "./access-control";

const db = getDb();

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: schema,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false, // Можно включить позже
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day (update session if it's older than this)
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // 5 minutes
    },
  },
  plugins: [
    admin({
      defaultRole: "user",
      adminRoles: ["admin"],
      impersonationSessionDuration: 60 * 60, // 1 hour
      ac, // Access Control
      roles, // Роли с permissions
    }),
  ],
  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production",
    cookieSameSite: "lax"
  },
  trustedOrigins: [
    "http://localhost:3000", // Next.js dev
    "http://localhost:3001", // API dev
    "http://localhost:3002", // Web dev
    "http://localhost:3003", // Admin dev
    "http://localhost:3004", // Web dev
  ],
});

export type Auth = typeof auth;
