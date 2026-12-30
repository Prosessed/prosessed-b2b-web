import { isAllowedFilePath, isAllowedProsessedOrigin } from "@/lib/utils/tenant-url"
import { NextRequest, NextResponse } from "next/server"
import sharp from "sharp"

/**
 * Same-origin image proxy for Prosessed /files URLs.
 * Local hosts use it to avoid cross-origin image loads.
 * List pages also request ?w= so the response is a small thumbnail.
 * Only allows Prosessed HTTPS/HTTP origins.
 */

const THUMB_CACHE_LIMIT = 240
const MAX_BYTES = 20 * 1024 * 1024

/** Files are served from the storefront origin, so nothing in them may run as script. */
const SAFETY_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
}
const thumbCache = new Map<string, { body: Buffer; type: string }>()

const rememberThumb = (key: string, value: { body: Buffer; type: string }) => {
  if (thumbCache.size >= THUMB_CACHE_LIMIT) {
    const oldest = thumbCache.keys().next().value
    if (oldest) thumbCache.delete(oldest)
  }
  thumbCache.set(key, value)
}

const parseThumbWidth = (raw: string | null): number => {
  if (!raw) return 0
  const width = Number(raw)
  if (!Number.isFinite(width)) return 0
  return Math.min(640, Math.max(64, Math.round(width)))
}

export async function GET(req: NextRequest) {
  const src = req.nextUrl.searchParams.get("src")
  if (!src) {
    return NextResponse.json({ message: "Missing src" }, { status: 400 })
  }

  let parsed: URL
  try {
    parsed = new URL(src)
  } catch {
    return NextResponse.json({ message: "Invalid src" }, { status: 400 })
  }

  if (!isAllowedProsessedOrigin(parsed.origin)) {
    return NextResponse.json({ message: "Origin not allowed" }, { status: 403 })
  }

  if (!isAllowedFilePath(parsed.pathname)) {
    return NextResponse.json({ message: "Path not allowed" }, { status: 403 })
  }

  const thumbWidth = parseThumbWidth(req.nextUrl.searchParams.get("w"))
  const cacheKey = `${parsed.toString()}|${thumbWidth}`
  if (thumbWidth > 0) {
    const cached = thumbCache.get(cacheKey)
    if (cached) {
      return new NextResponse(new Uint8Array(cached.body), {
        status: 200,
        headers: {
          ...SAFETY_HEADERS,
          "content-type": cached.type,
          "cache-control": "public, max-age=86400",
        },
      })
    }
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      method: "GET",
      cache: "force-cache",
      headers: { Accept: "image/*,*/*" },
    })

    if (!upstream.ok) {
      return NextResponse.json(
        { message: "Upstream image failed" },
        { status: upstream.status === 404 ? 404 : 502 }
      )
    }

    // Redirects are followed, so check where the bytes actually came from.
    if (upstream.url) {
      const final = new URL(upstream.url)
      if (!isAllowedProsessedOrigin(final.origin)) {
        return NextResponse.json({ message: "Origin not allowed" }, { status: 403 })
      }
      if (!isAllowedFilePath(final.pathname)) {
        return NextResponse.json({ message: "Path not allowed" }, { status: 403 })
      }
    }

    const contentType = upstream.headers.get("content-type") || "application/octet-stream"
    if (!/^(image\/|application\/octet-stream)/i.test(contentType)) {
      return NextResponse.json({ message: "Not an image" }, { status: 415 })
    }
    if (Number(upstream.headers.get("content-length")) > MAX_BYTES) {
      return NextResponse.json({ message: "Image too large" }, { status: 413 })
    }

    const buffer = Buffer.from(await upstream.arrayBuffer())
    if (buffer.byteLength > MAX_BYTES) {
      return NextResponse.json({ message: "Image too large" }, { status: 413 })
    }

    if (thumbWidth > 0) {
      try {
        const thumb = await sharp(buffer, { failOn: "none" })
          .rotate()
          .resize({ width: thumbWidth, withoutEnlargement: true })
          .webp({ quality: 72 })
          .toBuffer()
        rememberThumb(cacheKey, { body: thumb, type: "image/webp" })
        return new NextResponse(new Uint8Array(thumb), {
          status: 200,
          headers: {
            ...SAFETY_HEADERS,
            "content-type": "image/webp",
            "cache-control": "public, max-age=86400",
          },
        })
      } catch (error) {
        console.error("[api/media] thumbnail", parsed.toString(), error)
      }
    }

    const headers = new Headers(SAFETY_HEADERS)
    headers.set("content-type", contentType)
    headers.set("cache-control", "public, max-age=3600")

    return new NextResponse(new Uint8Array(buffer), { status: 200, headers })
  } catch (error) {
    console.error("[api/media]", parsed.toString(), error)
    return NextResponse.json({ message: "Upstream request failed" }, { status: 502 })
  }
}
