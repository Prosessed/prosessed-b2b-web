import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import type { AuthUser } from "@/lib/auth/types"
import {
  assertAllowedProsessedOrigin,
  isAllowedProsessedOrigin,
} from "@/lib/utils/tenant-url"

/** New HttpOnly session cookie (sid never exposed to JS). */
export const SESSION_COOKIE_KEY = "prosessed_session"

/** Legacy cookie that stored the full user object including secrets. */
export const LEGACY_AUTH_COOKIE_KEY = "prosessed_auth_session"

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

export type ServerSession = {
  sid: string
  companyUrl: string
  user: AuthUser
}

const asTrimmedString = (value: unknown): string => {
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return ""
}

const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  // Lax keeps the cookie on same-site navigations/fetches; Strict can drop it
  // in some localhost / soft-nav edge cases right after login.
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
}

const parseSessionPayload = (raw: string): ServerSession | null => {
  try {
    const parsed = JSON.parse(raw) as Partial<ServerSession> & {
      user?: Partial<AuthUser> & Record<string, unknown>
    }
    const sid = asTrimmedString(parsed.sid)
    const companyUrlRaw = asTrimmedString(parsed.companyUrl)
    if (!sid || !companyUrlRaw || !parsed.user || typeof parsed.user !== "object") {
      return null
    }

    let companyUrl: string
    try {
      companyUrl = assertAllowedProsessedOrigin(companyUrlRaw)
    } catch {
      return null
    }

    const email = asTrimmedString(parsed.user.email) || asTrimmedString(parsed.user.username)
    const customerId = asTrimmedString(parsed.user.customerId)
    const userCompanyRaw =
      asTrimmedString(parsed.user.companyUrl) || companyUrl

    if (!email || !customerId) return null

    let userCompanyUrl: string
    try {
      userCompanyUrl = assertAllowedProsessedOrigin(userCompanyRaw)
    } catch {
      return null
    }

    const user: AuthUser = {
      email,
      fullName: asTrimmedString(parsed.user.fullName) || email,
      username: asTrimmedString(parsed.user.username) || email,
      companyName: asTrimmedString(parsed.user.companyName) || userCompanyUrl,
      salesPerson: asTrimmedString(parsed.user.salesPerson),
      customerId,
      isCustomer: Boolean(parsed.user.isCustomer),
      defaultWarehouse: asTrimmedString(parsed.user.defaultWarehouse),
      defaultPaymentTerm: asTrimmedString(parsed.user.defaultPaymentTerm),
      defaultCurrency: asTrimmedString(parsed.user.defaultCurrency),
      companyUrl: userCompanyUrl,
      disablePriceEdit: Boolean(parsed.user.disablePriceEdit),
      disableDiscountApply: Boolean(parsed.user.disableDiscountApply),
    }

    return { sid, companyUrl, user: { ...user, companyUrl } }
  } catch {
    return null
  }
}

export const readSession = async (): Promise<ServerSession | null> => {
  try {
    const cookieStore = await cookies()
    const raw = cookieStore.get(SESSION_COOKIE_KEY)?.value
    if (!raw) return null
    return parseSessionPayload(raw)
  } catch (error) {
    console.error("[readSession] Failed to read session cookie:", error)
    return null
  }
}

const buildSessionPayload = (session: ServerSession): ServerSession => {
  const companyUrl = assertAllowedProsessedOrigin(session.companyUrl)
  const sid = session.sid.trim()
  if (!sid) throw new Error("Missing session id")

  const email = asTrimmedString(session.user.email) || asTrimmedString(session.user.username)
  const customerId = asTrimmedString(session.user.customerId)
  if (!email || !customerId) {
    throw new Error("Login response missing email or customer id")
  }

  return {
    sid,
    companyUrl,
    user: {
      ...session.user,
      email,
      customerId,
      companyUrl: assertAllowedProsessedOrigin(session.user.companyUrl || companyUrl),
    },
  }
}

/** Attach the HttpOnly session cookie to a Route Handler response (reliable Set-Cookie). */
export const attachSessionCookie = (
  response: NextResponse,
  session: ServerSession
): NextResponse => {
  const payload = buildSessionPayload(session)
  response.cookies.set(SESSION_COOKIE_KEY, JSON.stringify(payload), sessionCookieOptions)
  return response
}

/** Clear session cookie on a Route Handler response. */
export const clearSessionCookie = (response: NextResponse): NextResponse => {
  response.cookies.set(SESSION_COOKIE_KEY, "", {
    ...sessionCookieOptions,
    maxAge: 0,
  })
  return response
}

export const clearLegacyAuthCookieOnResponse = (response: NextResponse): NextResponse => {
  response.cookies.set(LEGACY_AUTH_COOKIE_KEY, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  })
  return response
}

/** @deprecated Prefer attachSessionCookie on the Route Handler response. */
export const writeSession = async (session: ServerSession): Promise<void> => {
  const payload = buildSessionPayload(session)
  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE_KEY, JSON.stringify(payload), sessionCookieOptions)
}

export const clearSession = async (): Promise<void> => {
  try {
    const cookieStore = await cookies()
    cookieStore.set(SESSION_COOKIE_KEY, "", { ...sessionCookieOptions, maxAge: 0 })
  } catch (error) {
    console.error("[clearSession] Failed to clear session cookie:", error)
  }
}

export type LegacyAuthCookie = {
  sid?: string
  companyUrl?: string
  apiKey?: string
  apiSecret?: string
}

/** Read the old cookie that stored secrets; used only for revoke + delete. */
export const readLegacyAuthCookie = async (): Promise<LegacyAuthCookie | null> => {
  try {
    const cookieStore = await cookies()
    const raw = cookieStore.get(LEGACY_AUTH_COOKIE_KEY)?.value
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const companyUrl =
      typeof parsed.companyUrl === "string" ? parsed.companyUrl : undefined
    return {
      sid: typeof parsed.sid === "string" ? parsed.sid.trim() : undefined,
      companyUrl:
        companyUrl && isAllowedProsessedOrigin(companyUrl)
          ? assertAllowedProsessedOrigin(companyUrl)
          : undefined,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : undefined,
      apiSecret: typeof parsed.apiSecret === "string" ? parsed.apiSecret : undefined,
    }
  } catch {
    return null
  }
}

export const clearLegacyAuthCookie = async (): Promise<void> => {
  try {
    const cookieStore = await cookies()
    cookieStore.set(LEGACY_AUTH_COOKIE_KEY, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    })
  } catch (error) {
    console.error("[clearLegacyAuthCookie] Failed:", error)
  }
}

/**
 * Revoke a Frappe session on the tenant. Best-effort — never throws to callers
 * that must still clear local cookies.
 */
export const revokeUpstreamSession = async (
  companyUrl: string,
  sid: string
): Promise<void> => {
  let origin: string
  try {
    origin = assertAllowedProsessedOrigin(companyUrl)
  } catch {
    return
  }

  const trimmedSid = sid.trim()
  if (!trimmedSid || trimmedSid.length > 512) return

  const url = `${origin}/api/method/prosessed_orderit.api.logout_all_devices`

  try {
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${trimmedSid}`,
      },
      body: JSON.stringify({ sid: trimmedSid }),
      cache: "no-store",
    })
  } catch (error) {
    console.error("[revokeUpstreamSession] Upstream logout failed:", origin, error)
  }
}
