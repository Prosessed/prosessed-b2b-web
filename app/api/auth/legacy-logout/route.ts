import { NextRequest, NextResponse } from "next/server"
import {
  clearLegacyAuthCookieOnResponse,
  readLegacyAuthCookie,
  revokeUpstreamSession,
} from "@/lib/server/session"
import {
  assertAllowedProsessedOrigin,
  isAllowedProsessedOrigin,
} from "@/lib/utils/tenant-url"

const MAX_SID_LENGTH = 512

/**
 * Force-logout path for browsers still holding old localStorage credentials.
 * Revokes the provided sid (and any legacy cookie sid) then deletes the old cookie.
 */
export async function POST(req: NextRequest) {
  let body: { sid?: unknown; companyUrl?: unknown } = {}
  try {
    body = (await req.json()) as { sid?: unknown; companyUrl?: unknown }
  } catch {
    body = {}
  }

  const targets: Array<{ sid: string; companyUrl: string }> = []

  const bodySid = typeof body.sid === "string" ? body.sid.trim() : ""
  const bodyCompanyUrl =
    typeof body.companyUrl === "string" ? body.companyUrl.trim() : ""

  if (
    bodySid &&
    bodySid.length <= MAX_SID_LENGTH &&
    bodyCompanyUrl &&
    isAllowedProsessedOrigin(bodyCompanyUrl)
  ) {
    try {
      targets.push({
        sid: bodySid,
        companyUrl: assertAllowedProsessedOrigin(bodyCompanyUrl),
      })
    } catch {
      /* ignore invalid origin */
    }
  }

  const legacy = await readLegacyAuthCookie()
  if (
    legacy?.sid &&
    legacy.sid.length <= MAX_SID_LENGTH &&
    legacy.companyUrl
  ) {
    const already = targets.some(
      (t) => t.sid === legacy.sid && t.companyUrl === legacy.companyUrl
    )
    if (!already) {
      targets.push({ sid: legacy.sid, companyUrl: legacy.companyUrl })
    }
  }

  for (const target of targets) {
    await revokeUpstreamSession(target.companyUrl, target.sid)
  }

  const response = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  })
  clearLegacyAuthCookieOnResponse(response)
  return response
}
