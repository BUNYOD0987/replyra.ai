/**
 * Platform-admin gate. An email is an admin iff it is listed in ADMIN_EMAILS
 * (comma-separated, case-insensitive). The operator controls the list via env,
 * so granting or revoking admin is a config change with no code deploy.
 *
 * This is the ONLY source of truth for admin access — both the Bull Board
 * guard (src/index.ts) and the admin data API (modules/admin-data) call it.
 */
export function isAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email.toLowerCase())
}
