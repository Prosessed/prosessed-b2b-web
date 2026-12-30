import { isAllowedFilePath } from "@/lib/utils/tenant-url"

/**
 * Normalises product image from API: can be string or string[].
 * Returns the first URL for display, or undefined if none.
 */
export function getFirstImageUrl(
  image: string | string[] | null | undefined
): string | undefined {
  if (image == null) return undefined
  if (Array.isArray(image)) return image.length > 0 ? image[0] : undefined
  return typeof image === "string" ? image : undefined
}

const rawImageStrings = (value: unknown): string[] => {
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed ? [trimmed] : []
  }
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => rawImageStrings(entry))
}

const isPlaceholderImage = (value: string): boolean =>
  value === "/no-image.svg" || value.endsWith("/no-image.svg")

/** Thumbnail URL first, then the original file, skipping empty and placeholder values. */
export function collectProductImageUrls(
  values: unknown[],
  companyBaseUrl: string | null | undefined
): string[] {
  const urls: string[] = []
  const seen = new Set<string>()

  for (const value of values) {
    for (const raw of rawImageStrings(value)) {
      if (isPlaceholderImage(raw)) continue
      for (const url of [
        getThumbnailImageUrl(raw, companyBaseUrl),
        getDisplayImageUrl(raw, companyBaseUrl),
      ]) {
        if (!url || seen.has(url) || isPlaceholderImage(url)) continue
        seen.add(url)
        urls.push(url)
      }
    }
  }

  return urls
}

type LineItemImageFields = {
  image?: string | string[] | null
  image_url?: string | string[] | null
  website_image?: string | string[] | null
  thumbnail?: string | string[] | null
  item_image?: string | string[] | null
  item_code?: string | null
}

/**
 * Prefer an image already on the line item; otherwise use a lookup by item_code.
 * Order/quote detail APIs currently omit images even when the product catalog has them.
 */
export function resolveLineItemImage(
  item: LineItemImageFields | null | undefined,
  imageByItemCode?: Record<string, string | string[] | null | undefined> | null
): string | undefined {
  const fromItem = getFirstImageUrl(
    item?.image ?? item?.image_url ?? item?.website_image ?? item?.thumbnail ?? item?.item_image
  )
  if (fromItem) return fromItem
  const code = typeof item?.item_code === "string" ? item.item_code : ""
  if (!code || !imageByItemCode) return undefined
  return getFirstImageUrl(imageByItemCode[code])
}

const isLocalDevHost = (): boolean => {
  if (typeof window === "undefined") return false
  const host = window.location.hostname.toLowerCase()
  return host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost")
}

const toAbsoluteTenantUrl = (
  imageUrl: string,
  companyBaseUrl: string | null | undefined
): string => {
  const trimmed = imageUrl.trim()
  if (isAllowedFilePath(trimmed)) {
    if (!companyBaseUrl) return trimmed
    const base = companyBaseUrl.replace(/\/$/, "")
    return `${base}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`
  }
  return trimmed
}

const toProxiedMediaUrl = (absoluteUrl: string): string => {
  try {
    const parsed = new URL(absoluteUrl)
    if (!isAllowedFilePath(parsed.pathname)) {
      return absoluteUrl
    }
    if (
      parsed.hostname !== "internal.prosessed.com" &&
      !parsed.hostname.endsWith(".prosessed.com")
    ) {
      return absoluteUrl
    }
    return `/api/media?src=${encodeURIComponent(parsed.toString())}`
  } catch {
    return absoluteUrl
  }
}

/** Shown when an item has no image, or the image file fails to load. */
export const NO_IMAGE_SRC = "/no-image.svg"

/** Catalogue cards render at about this width; the file itself is a small WebP. */
export const LIST_THUMBNAIL_WIDTH = 320

const toAbsoluteImageUrl = (
  imageUrl: string,
  companyBaseUrl: string | null | undefined
): string => toAbsoluteTenantUrl(imageUrl, companyBaseUrl)

const toThumbnailMediaUrl = (absoluteUrl: string, width: number): string => {
  try {
    const parsed = new URL(absoluteUrl)
    if (!isAllowedFilePath(parsed.pathname)) {
      return absoluteUrl
    }
    if (
      parsed.hostname !== "internal.prosessed.com" &&
      !parsed.hostname.endsWith(".prosessed.com")
    ) {
      return absoluteUrl
    }
    return `/api/media?src=${encodeURIComponent(parsed.toString())}&w=${width}`
  } catch {
    return absoluteUrl
  }
}

/**
 * If the image URL from the API starts with "/files", prepend the logged-in
 * company base URL so the image loads from the correct tenant.
 * On local *.localhost previews, rewrite Prosessed file URLs through /api/media
 * so the browser does not load them cross-origin (which shows alt text).
 * Use this for the original file (item detail, zoom).
 */
export function getDisplayImageUrl(
  imageUrl: string | null | undefined,
  companyBaseUrl: string | null | undefined
): string {
  if (!imageUrl || typeof imageUrl !== "string") return imageUrl ?? ""
  const absolute = toAbsoluteImageUrl(imageUrl, companyBaseUrl)
  if (typeof window !== "undefined" && isLocalDevHost()) {
    return toProxiedMediaUrl(absolute)
  }
  return absolute
}

/**
 * Small list thumbnail. Always goes through /api/media so the server can
 * resize the original file. Item detail should keep using getDisplayImageUrl.
 */
export function getThumbnailImageUrl(
  imageUrl: string | null | undefined,
  companyBaseUrl: string | null | undefined,
  width: number = LIST_THUMBNAIL_WIDTH
): string {
  if (!imageUrl || typeof imageUrl !== "string" || !imageUrl.trim()) return ""
  if (imageUrl === NO_IMAGE_SRC || imageUrl.startsWith("data:")) return imageUrl
  const absolute = toAbsoluteImageUrl(imageUrl.trim(), companyBaseUrl)
  if (absolute.startsWith("/api/media")) return absolute
  const thumb = toThumbnailMediaUrl(absolute, width)
  if (thumb !== absolute) return thumb
  return getDisplayImageUrl(imageUrl, companyBaseUrl)
}
