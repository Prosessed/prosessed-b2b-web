import { readSession } from "@/lib/server/session"
import { isAllowedProsessedOrigin } from "@/lib/utils/tenant-url"
import { NextRequest, NextResponse } from "next/server"

const SESSION_HEADER = "x-proxy-session"
const ORIGIN_HEADER = "x-proxy-origin"

const buildTargetUrl = (req: NextRequest, pathParts: string[], origin: string): string => {
  const rawPath = `/${pathParts.join("/")}`
  const search = req.nextUrl.search || ""
  return `${origin.replace(/\/$/, "")}${rawPath}${search}`
}

const isSameOriginRequest = (req: NextRequest): boolean => {
  const secFetchSite = req.headers.get("sec-fetch-site")
  if (secFetchSite && secFetchSite !== "same-origin") return false
  return true
}

const forward = async (req: NextRequest, pathParts: string[]) => {
  // Custom header required so cookie-authenticated requests are not simple CSRF.
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 })
  }

  if (!pathParts.length) {
    return NextResponse.json({ message: "Missing path" }, { status: 400 })
  }

  // Only proxy Frappe/API paths — never arbitrary upstream URLs.
  if (pathParts[0] !== "api") {
    return NextResponse.json({ message: "Proxy path not allowed" }, { status: 403 })
  }

  const useSession = req.headers.get(SESSION_HEADER) === "1"
  let origin: string | null = null
  let authorization: string | null = null

  if (useSession) {
    const session = await readSession()
    if (!session) {
      return NextResponse.json({ message: "Not authenticated" }, { status: 401 })
    }
    origin = session.companyUrl
    authorization = `Bearer ${session.sid}`
  } else {
    const headerOrigin = req.headers.get(ORIGIN_HEADER)
    if (!isAllowedProsessedOrigin(headerOrigin)) {
      return NextResponse.json({ message: "Proxy origin not allowed" }, { status: 403 })
    }
    origin = headerOrigin
    // Anonymous proxy calls never forward a client Authorization header.
  }

  if (!origin || !isAllowedProsessedOrigin(origin)) {
    return NextResponse.json({ message: "Proxy origin not allowed" }, { status: 403 })
  }

  const targetUrl = buildTargetUrl(req, pathParts, origin)
  const headers = new Headers()

  // Never trust a browser-supplied Authorization header.
  if (authorization) headers.set("Authorization", authorization)

  const contentType = req.headers.get("content-type")
  if (contentType) headers.set("Content-Type", contentType)

  const accept = req.headers.get("accept")
  if (accept) headers.set("Accept", accept)

  const method = req.method.toUpperCase()
  const hasBody = method !== "GET" && method !== "HEAD"
  const body = hasBody ? await req.arrayBuffer() : undefined

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body,
      cache: "no-store",
    })

    const responseHeaders = new Headers()
    const upstreamContentType = upstream.headers.get("content-type")
    if (upstreamContentType) responseHeaders.set("content-type", upstreamContentType)

    const contentDisposition = upstream.headers.get("content-disposition")
    if (contentDisposition) responseHeaders.set("content-disposition", contentDisposition)

    const buffer = await upstream.arrayBuffer()
    return new NextResponse(buffer, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    })
  } catch (error) {
    console.error("[api/proxy]", targetUrl, error)
    return NextResponse.json({ message: "Upstream request failed" }, { status: 502 })
  }
}

type RouteContext = { params: Promise<{ path: string[] }> }

export async function GET(req: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return forward(req, path)
}

export async function POST(req: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return forward(req, path)
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return forward(req, path)
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return forward(req, path)
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { path } = await context.params
  return forward(req, path)
}
