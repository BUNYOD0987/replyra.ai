import { createAuthClient } from "better-auth/react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3011";

/**
 * Browser-side better-auth client (React hooks: useSession, signIn, signUp, signOut).
 * Talks to the Elysia API (@replyra/api) which mounts better-auth's handler.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: { credentials: "include" },
});

export const { useSession, signIn, signUp, signOut } = authClient;
