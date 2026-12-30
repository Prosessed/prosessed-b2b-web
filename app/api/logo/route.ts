import { readFile } from "fs/promises"
import path from "path"
import { NextRequest, NextResponse } from "next/server"
import sharp from "sharp"
import { knockoutLogoPixels } from "@/lib/images/knockout-logo-background"
import { isAllowedFilePath, isAllowedProsessedOrigin } from "@/lib/utils/tenant-url"

const MAX_BYTES = 8 * 1024 * 1024
// The background knockout is synchronous and grows steeply with size.
const MAX_SIDE = 768
const MAX_INPUT_PIXELS = 40_000_000

const unwrapMediaSrc = (src: string): string => {
  try {
    const parsed = new URL(src, "http://local.invalid")
    if (parsed.pathname === "/api/media") {
      return parsed.searchParams.get("src") || src
    }
  } catch {
    return src
  }
  return src
}

const isAllowedRemoteLogo = (src: string): boolean => {
  try {
    const parsed = new URL(src)
    if (!isAllowedProsessedOrigin(parsed.origin)) return false
    return isAllowedFilePath(parsed.pathname)
  } catch {
    return false
  }
}

const readLocalBrandLogo = async (src: string): Promise<Buffer | null> => {
  if (!src.startsWith("/brands/") || src.includes("..")) return null

  const publicRoot = path.resolve(process.cwd(), "public")
  const filePath = path.resolve(publicRoot, `.${src}`)
  if (!filePath.startsWith(publicRoot + path.sep)) return null

  try {
    return await readFile(filePath)
  } catch {
    return null
  }
}

const loadLogoBytes = async (src: string): Promise<Buffer | null> => {
  if (src.startsWith("/")) return readLocalBrandLogo(src)
  if (!isAllowedRemoteLogo(src)) return null

  const upstream = await fetch(src, {
    method: "GET",
    cache: "force-cache",
    headers: { Accept: "image/*,*/*" },
  })
  if (!upstream.ok) return null
  if (upstream.url && !isAllowedRemoteLogo(upstream.url)) return null
  if (Number(upstream.headers.get("content-length")) > MAX_BYTES) return null

  const buffer = Buffer.from(await upstream.arrayBuffer())
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) return null
  return buffer
}

export async function GET(req: NextRequest) {
  const rawSrc = req.nextUrl.searchParams.get("src")
  if (!rawSrc) {
    return NextResponse.json({ message: "Missing src" }, { status: 400 })
  }

  const src = unwrapMediaSrc(rawSrc.trim())

  try {
    const input = await loadLogoBytes(src)
    if (!input) {
      return NextResponse.json({ message: "Logo not allowed" }, { status: 403 })
    }

    const image = sharp(input, { failOn: "none", limitInputPixels: MAX_INPUT_PIXELS })
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .ensureAlpha()
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true })
    const pixels = new Uint8Array(data)
    knockoutLogoPixels(pixels, info.width, info.height)

    const output = await sharp(pixels, {
      raw: {
        width: info.width,
        height: info.height,
        channels: 4,
      },
    })
      .png()
      .toBuffer()

    return new NextResponse(new Uint8Array(output), {
      status: 200,
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=3600",
      },
    })
  } catch (error) {
    console.error("[api/logo]", src, error)
    return NextResponse.json({ message: "Logo processing failed" }, { status: 502 })
  }
}
