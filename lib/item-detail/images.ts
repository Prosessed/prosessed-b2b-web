import { getDisplayImageUrl, getFirstImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import { getApiBaseUrl } from "@/lib/api/client"

type ProductImageSource = {
  image?: string | string[] | null
  image_url?: string | string[] | null
  website_image?: string | string[] | null
  thumbnail?: string | string[] | null
  item_image?: string | string[] | null
}

const collectRawImageSources = (
  imageOrProduct: string | string[] | ProductImageSource | null | undefined
): Array<string | string[]> => {
  if (imageOrProduct == null) return []
  if (typeof imageOrProduct === "string" || Array.isArray(imageOrProduct)) {
    return [imageOrProduct]
  }
  const p = imageOrProduct
  return [p.image, p.image_url, p.website_image, p.thumbnail, p.item_image].filter(
    (v): v is string | string[] => v != null && v !== ""
  )
}

/** Normalize product images into absolute display URLs (catalog + detail fields). */
export const resolveProductImageUrls = (
  imageOrProduct: string | string[] | ProductImageSource | null | undefined
): string[] => {
  const base = getApiBaseUrl()
  const urls: string[] = []
  const seen = new Set<string>()

  for (const src of collectRawImageSources(imageOrProduct)) {
    const list = Array.isArray(src)
      ? src
      : typeof src === "string" && src.trim()
        ? [src]
        : []
    for (const entry of list) {
      const display = getDisplayImageUrl(entry, base)
      if (!display?.trim() || seen.has(display)) continue
      seen.add(display)
      urls.push(display)
    }
  }

  // Last resort: first URL from any nested field via getFirstImageUrl
  if (urls.length === 0 && imageOrProduct && typeof imageOrProduct === "object" && !Array.isArray(imageOrProduct)) {
    const fallback = getFirstImageUrl(
      imageOrProduct.image ??
        imageOrProduct.image_url ??
        imageOrProduct.website_image ??
        imageOrProduct.thumbnail ??
        imageOrProduct.item_image
    )
    const display = getDisplayImageUrl(fallback, base)
    if (display?.trim()) urls.push(display)
  }

  return urls.length > 0 ? urls : [NO_IMAGE_SRC]
}
