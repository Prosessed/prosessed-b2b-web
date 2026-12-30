import { NextRequest, NextResponse } from "next/server"
import { loadCustomerNewArrivals } from "@/lib/server/new-arrivals"
import { readSession } from "@/lib/server/session"

const isSameOriginRequest = (req: NextRequest): boolean => {
  const secFetchSite = req.headers.get("sec-fetch-site")
  if (secFetchSite && secFetchSite !== "same-origin") return false
  return true
}

const asPositiveInt = (value: unknown, fallback: number): number => {
  const parsed = typeof value === "number" ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

const readQuery = async (req: NextRequest) => {
  const params = req.nextUrl.searchParams
  let body: Record<string, unknown> = {}
  if (req.method !== "GET") {
    body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  }

  return {
    page: asPositiveInt(body.page ?? params.get("page"), 1),
    page_size: asPositiveInt(body.page_size ?? params.get("page_size"), 20),
    search: asText(body.search ?? body.search_term ?? params.get("search") ?? params.get("q")),
    item_group: asText(body.item_group ?? params.get("item_group") ?? params.get("category")),
    warehouse: asText(body.warehouse ?? params.get("warehouse")),
  }
}

const handle = async (req: NextRequest) => {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ message: "Forbidden" }, { status: 403 })
  }

  const session = await readSession()
  if (!session) {
    return NextResponse.json({ message: "Not authenticated" }, { status: 401 })
  }

  try {
    const query = await readQuery(req)
    const result = await loadCustomerNewArrivals(session, query)
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    })
  } catch (error) {
    const status =
      error && typeof error === "object" && "status" in error && typeof error.status === "number"
        ? error.status
        : 502
    const message = error instanceof Error ? error.message : "Could not load new arrivals"
    return NextResponse.json({ message }, { status })
  }
}

export async function GET(req: NextRequest) {
  return handle(req)
}

export async function POST(req: NextRequest) {
  return handle(req)
}
