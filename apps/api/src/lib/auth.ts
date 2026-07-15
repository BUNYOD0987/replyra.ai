import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "@replyra/db";

if (!process.env.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is not set");
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.API_URL ?? "http://localhost:3011",
  trustedOrigins: [
    process.env.WEB_URL ?? "http://localhost:3000",
    "http://localhost:3000",
    "https://linza-app.vercel.app",
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 100,
  },
  advanced: {
    cookiePrefix: "replyra",
    // Cross-origin: Vercel (linza-app.vercel.app) → Render (better-than-zowy-ai.onrender.com)
    // SameSite=None + Secure is REQUIRED for the browser to send the session cookie
    // on cross-origin fetch requests with credentials: "include".
    // Locally (http) Secure must be false, otherwise the browser drops the cookie.
    defaultCookieAttributes: {
      sameSite: "none",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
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
            .returning();
          await db.insert(schema.workspaceMembers).values({
            workspaceId: workspace.id,
            userId: user.id,
            role: "owner",
          });
        },
      },
    },
  },
});

export type Auth = typeof auth;
