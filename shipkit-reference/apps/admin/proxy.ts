import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { treaty } from '@elysiajs/eden'
import type { App } from '@workspace/api/src/app'
import { betterFetch } from "@better-fetch/fetch";
import type { Session } from "better-auth/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/**
 * Proxy to protect admin routes
 * Checks if user is authenticated and has admin or moderator role
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip auth check for public routes
  if (pathname.startsWith("/login") || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  // Get session cookie
  const sessionToken = request.cookies.get("better-auth.session_token")?.value;

  if (!sessionToken) {
    // Not authenticated, redirect to login
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    // Verify session with Better Auth API using betterFetch
    const { data: session, error } = await betterFetch<Session>("/api/auth/get-session", {
      baseURL: API_URL,
      headers: {
        cookie: request.headers.get("cookie") || "",
      },
    });

    if (!session) {
      // Invalid session, redirect to login
      return NextResponse.redirect(new URL("/login", request.url));
    }

    // Create Eden client with session cookie for API calls
    const api = treaty<App>(API_URL, {
      fetch: {
        credentials: 'include',
      },
      headers: {
        cookie: request.headers.get("cookie") || "",
      },
    });

    // Check if user has admin access permission
    const {data: accessResponse, status: accessStatus} = await api.api.v1.admin['check-access'].get({
      headers: {
        cookie: request.headers.get("cookie") || "",
      },
    });

    if (accessStatus !== 200 || !accessResponse?.hasAccess) {
      // User doesn't have admin access
      return NextResponse.redirect(new URL("/unauthorized", request.url));
    }

    // User is authenticated and has admin access
    return NextResponse.next();
  } catch (error) {
    console.error("Proxy auth error:", error);
    return NextResponse.redirect(new URL("/login", request.url));
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     * - login page
     */
    "/((?!_next/static|_next/image|favicon.ico|login|unauthorized).*)",
  ],
};
