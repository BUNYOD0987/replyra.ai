import { db, schema } from "@replyra/db"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"

if (!process.env.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is not set")
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.API_URL ?? "http://localhost:3002",
  trustedOrigins: [
    process.env.WEB_URL ?? "http://localhost:3000",
    "http://localhost:3000",
    "https://replyra-app.vercel.app",
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 100,
  },
  advanced: {
    cookiePrefix: "replyra",
    // Cross-origin: Vercel (replyra-app.vercel.app) → Render (better-than-zowy-ai.onrender.com)
    // SameSite=None + Secure is REQUIRED for the browser to send the session cookie
    // on cross-origin fetch requests with credentials: "include".
    // Locally (http) browsers reject SameSite=None without Secure entirely,
    // and Secure cookies never survive http — so use Lax there: web (:3000)
    // and api (:3011) are both localhost, which browsers treat as same-site.
    defaultCookieAttributes:
      process.env.NODE_ENV === "production"
        ? { sameSite: "none", secure: true, httpOnly: true }
        : { sameSite: "lax", secure: false, httpOnly: true },
    crossSubDomainCookies: {
      enabled: false,
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * Number(process.env.SESSION_MAX_AGE_DAYS ?? 30),
    updateAge: 60 * 60 * 24, // refresh session once per day
  },
  rateLimit: {
    // Per-IP rate limiting on auth endpoints to slow brute-force attempts.
    window: 60, // seconds
    max: 20, // requests per window globally
    rules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          // Auto-provision a personal workspace + owner membership for each new user.
          // Mirrors the legacy register-route transaction (user → workspace → member).
          const [workspace] = await db
            .insert(schema.workspaces)
            .values({
              name: `${user.name}'s workspace`,
              ownerId: user.id,
              plan: "free",
            })
            .returning()
          await db.insert(schema.workspaceMembers).values({
            workspaceId: workspace.id,
            userId: user.id,
            role: "owner",
          })
        },
      },
    },
  },
})

export type Auth = typeof auth
