import { NextRequest, NextResponse } from "next/server"
import type { Company, LoginResponse } from "@/lib/auth/types"
import { mapLoginResponseToSession } from "@/lib/auth/utils"
import {
  attachSessionCookie,
  clearLegacyAuthCookieOnResponse,
} from "@/lib/server/session"
import { assertAllowedProsessedOrigin } from "@/lib/utils/tenant-url"

type PasswordLoginBody = {
  method: "password"
  email: string
  password: string
  companyUrl: string
  companyName?: string
}

type EmailOtpLoginBody = {
  method: "otp"
  email: string
  otp: string
  companyUrl: string
  companyName?: string
}

type MobileOtpLoginBody = {
  method: "mobile-otp"
  mobile: string
  otp: string
  companyUrl: string
  companyName?: string
}

type LoginBody = PasswordLoginBody | EmailOtpLoginBody | MobileOtpLoginBody

const readFrappeMessage = (data: unknown, fallback: string): string => {
  if (!data || typeof data !== "object") return fallback
  const root = data as { message?: unknown }
  if (typeof root.message === "string" && root.message.trim()) return root.message
  if (
    root.message &&
    typeof root.message === "object" &&
    "message" in root.message &&
    typeof (root.message as { message?: unknown }).message === "string"
  ) {
    const nested = (root.message as { message: string }).message.trim()
    if (nested) return nested
  }
  return fallback
}

const postUpstreamLogin = async (
  origin: string,
  path: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: LoginResponse | Record<string, unknown> }> => {
  const response = await fetch(`${origin}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  })

  let data: LoginResponse | Record<string, unknown> = {}
  try {
    data = (await response.json()) as LoginResponse
  } catch {
    data = {}
  }

  return { ok: response.ok, status: response.status, data }
}

export async function POST(req: NextRequest) {
  let body: LoginBody
  try {
    body = (await req.json()) as LoginBody
  } catch {
    return NextResponse.json({ message: "Invalid request body" }, { status: 400 })
  }

  if (!body || typeof body !== "object" || !("method" in body)) {
    return NextResponse.json({ message: "Missing login method" }, { status: 400 })
  }

  let origin: string
  try {
    origin = assertAllowedProsessedOrigin(body.companyUrl)
  } catch {
    return NextResponse.json(
      { message: "Company URL is not an allowed Prosessed host" },
      { status: 403 }
    )
  }

  const company: Company = {
    company_name:
      typeof body.companyName === "string" && body.companyName.trim()
        ? body.companyName.trim()
        : origin,
    company_url: origin,
  }

  try {
    let upstream: {
      ok: boolean
      status: number
      data: LoginResponse | Record<string, unknown>
    }

    if (body.method === "password") {
      const email = typeof body.email === "string" ? body.email.trim() : ""
      const password = typeof body.password === "string" ? body.password : ""
      if (!email || !password) {
        return NextResponse.json({ message: "Email and password are required" }, { status: 400 })
      }
      upstream = await postUpstreamLogin(origin, "/api/method/prosessed_orderit.api.login", {
        usr: email,
        pwd: password,
        platform: "web",
      })
    } else if (body.method === "otp") {
      const email = typeof body.email === "string" ? body.email.trim() : ""
      const otp = typeof body.otp === "string" ? body.otp.trim() : ""
      if (!email || !otp) {
        return NextResponse.json({ message: "Email and OTP are required" }, { status: 400 })
      }
      upstream = await postUpstreamLogin(
        origin,
        "/api/method/prosessed_orderit.auth.verify_otp_and_login",
        { email, otp_code: otp }
      )
    } else if (body.method === "mobile-otp") {
      const mobile = typeof body.mobile === "string" ? body.mobile.trim() : ""
      const otp = typeof body.otp === "string" ? body.otp.trim() : ""
      if (!mobile || !otp) {
        return NextResponse.json({ message: "Mobile and OTP are required" }, { status: 400 })
      }
      upstream = await postUpstreamLogin(origin, "/api/method/prosessed_orderit.api.login", {
        mobile_number: mobile,
        otp,
        platform: "web",
      })
    } else {
      return NextResponse.json({ message: "Unsupported login method" }, { status: 400 })
    }

    const data = upstream.data as LoginResponse
    const successKey = data?.message?.success_key
    if (!upstream.ok || successKey !== 1) {
      return NextResponse.json(
        {
          message: readFrappeMessage(
            upstream.data,
            "Authentication failed"
          ),
        },
        { status: upstream.status === 401 ? 401 : upstream.ok ? 401 : upstream.status || 401 }
      )
    }

    const { user, sid } = mapLoginResponseToSession(data, company)
    // Set the cookie on the response object so the browser always receives Set-Cookie.
    const response = NextResponse.json(
      { user },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    )
    attachSessionCookie(response, { sid, companyUrl: origin, user })
    clearLegacyAuthCookieOnResponse(response)
    return response
  } catch (error) {
    console.error("[api/auth/login]", error)
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Authentication failed"
    return NextResponse.json({ message }, { status: 401 })
  }
}
