import { treaty } from "@elysiajs/eden";
import type { App } from "../../../apps/api/src/app";

/**
 * Create Eden Treaty API client
 *
 * Usage:
 * const api = createApiClient(process.env.NEXT_PUBLIC_API_URL)
 */
export function createApiClient(apiUrl?: string) {
  const url = apiUrl || process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  return treaty<App>(url, {
    fetch: {
      credentials: "include", // Important for cookies/sessions
    },
  });
}

// Default client instance
export const api = createApiClient();
