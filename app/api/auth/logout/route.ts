import { NextResponse } from "next/server"
import {
  clearLegacyAuthCookieOnResponse,
  clearSessionCookie,
  readLegacyAuthCookie,
  readSession,
  revokeUpstreamSession,
} from "@/lib/server/session"

export async function POST() {
  const session = await readSession()
  if (session?.sid && session.companyUrl) {
    await revokeUpstreamSession(session.companyUrl, session.sid)
  }

  const legacy = await readLegacyAuthCookie()
  if (legacy?.sid && legacy.companyUrl) {
    await revokeUpstreamSession(legacy.companyUrl, legacy.sid)
  }

  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  })
  clearSessionCookie(response)
  clearLegacyAuthCookieOnResponse(response)
  return response
}
