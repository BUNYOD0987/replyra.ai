import { createAuthClient } from "better-auth/react"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/**
 * Browser-side better-auth client (React hooks: useSession, signIn, signUp, signOut).
 * Talks to the Elysia API (@replyra/api) which mounts better-auth's handler.
 */
export const authClient = createAuthClient({
  // basePath указан явно: better-auth дописывает /api/auth сам только когда
  // в baseURL нет пути. В проде API_URL = <origin>/backend (прокси-префикс,
  // см. rewrites в next.config.ts) — без явного /api/auth клиент стучался бы
  // в /backend/sign-in/email мимо обработчика.
  baseURL: `${API_URL}/api/auth`,
  fetchOptions: { credentials: "include" },
})

export const { useSession, signIn, signUp, signOut } = authClient
