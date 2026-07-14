"use client";

import { createAuthClient } from "better-auth/react";
import type { auth } from "@workspace/auth";

// IMPORTANT: Use NEXT_PUBLIC_APP_URL (not NEXT_PUBLIC_API_URL)
// Using the API URL with /api causes double path: /api/api/auth/
// BetterAuth appends /api/auth internally, so we only need the base app URL
export const authClient = createAuthClient<typeof auth>({
  baseURL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
});

export const {
  signIn,
  signUp,
  signOut,
  useSession,
} = authClient;
