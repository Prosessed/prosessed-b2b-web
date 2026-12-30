export type OpenSearchSections = {
  recent: boolean
  usuals: boolean
  categories: boolean
  brands: boolean
}

/**
 * Opened-search sections before the shopper types.
 * Recent searches and usuals hide when empty. Categories sit under usuals
 * only when there is no recent history. With no usuals, categories and brands show.
 */
export const openSearchSections = (input: {
  recentCount: number
  usualCount: number
}): OpenSearchSections => {
  const recent = input.recentCount > 0
  const usuals = input.usualCount > 0

  return {
    recent,
    usuals,
    categories: !usuals || !recent,
    brands: !usuals,
  }
}

export const listingRows = (payload: unknown): Record<string, unknown>[] => {
  if (!payload || typeof payload !== "object") return []
  const data = payload as {
    message?: { items?: unknown; data?: unknown; item_list?: unknown }
    items?: unknown
  }
  const rows =
    data.message?.items || data.message?.data || data.message?.item_list || data.items || []
  return Array.isArray(rows)
    ? rows.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    : []
}

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

export const packOf = (row: Record<string, unknown>): string =>
  textOf(row.pack_size) ||
  textOf(row.custom_pack_size) ||
  textOf(row.custom_pack) ||
  textOf(row.packing)

export type SearchBrandTile = {
  name: string
  image?: string
}

const brandImageOf = (row: Record<string, unknown>): string | undefined => {
  const image =
    textOf(row.image) ||
    textOf(row.brand_image) ||
    textOf(row.logo) ||
    textOf(row.image_url)
  return image || undefined
}

/** Brand names from the catalogue facet, plus an image when the payload includes one. */
export const brandTilesFromListing = (brandsData: unknown): SearchBrandTile[] => {
  if (!Array.isArray(brandsData) || brandsData.length === 0) return []

  const tiles: SearchBrandTile[] = []
  const seen = new Set<string>()

  for (const entry of brandsData) {
    if (!entry || typeof entry !== "object") continue
    const row = entry as Record<string, unknown>
    let name = ""
    if (typeof row.name === "string") name = row.name.trim()
    if (!name) {
      const key = Object.keys(row)[0]
      if (key) name = key.trim()
    }
    if (!name || name === "None") continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tiles.push({ name, image: brandImageOf(row) })
  }

  return tiles.sort((a, b) => a.name.localeCompare(b.name))
}
