// Export server-side auth
export { auth } from "./server";
export type { Auth } from "./server";

// Export client-side auth
export { authClient } from "./client";
export type { AuthClient } from "./client";


// Export schema
export * from "./auth-schema";

// Export Access Control (Better Auth Admin)
export { ac, roles, statements } from "./access-control";
export type { Statements, Roles } from "./access-control";

