export type HeaderVariant = "guest" | "app" | "pending"

/**
 * Login and signup keep the guest header until the route is left, because login()
 * commits the session while the password form is still on screen. Contact shows it
 * only to guests.
 */
export const resolveHeaderVariant = (
  pathname: string,
  isAuthenticated: boolean,
  isAuthLoading: boolean
): HeaderVariant => {
  if (pathname.startsWith("/login") || pathname.startsWith("/signup")) return "guest"
  if (!pathname.startsWith("/contact")) return "app"
  if (isAuthenticated) return "app"
  return isAuthLoading ? "pending" : "guest"
}
