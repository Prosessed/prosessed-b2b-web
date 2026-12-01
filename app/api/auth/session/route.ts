import { NextResponse } from "next/server"
import {
  clearLegacyAuthCookieOnResponse,
  readLegacyAuthCookie,
  readSession,
  revokeUpstreamSession,
} from "@/lib/server/session"

/**
 * Return the client-safe profile for the current HttpOnly session.
 * Also clears any leftover legacy auth cookie (and revokes it only when it
 * is not the same sid as the active session).
 */
export async function GET() {
  const session = await readSession()
  const legacy = await readLegacyAuthCookie()

  if (legacy?.sid && legacy.companyUrl) {
    const sameAsActive = Boolean(session && session.sid === legacy.sid)
    if (!sameAsActive) {
      await revokeUpstreamSession(legacy.companyUrl, legacy.sid)
    }
  }

  if (!session) {
    const response = NextResponse.json(
      { message: "Not authenticated" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    )
    if (legacy) clearLegacyAuthCookieOnResponse(response)
    return response
  }

  const response = NextResponse.json(
    { user: session.user },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  )
  if (legacy) clearLegacyAuthCookieOnResponse(response)
  return response
}
