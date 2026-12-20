import { decodeHtmlEntities, toPlainText } from "@/lib/utils/html"

const DESCRIPTION_FIELDS = [
  "description",
  "item_description",
  "web_long_description",
  "website_description",
  "web_description",
  "long_description",
  "short_description",
  "details",
  "highlights",
  "product_description",
  "custom_description",
] as const

const SKIP_KEY = /pricing_rule|rule_desc|image|code|name|group|uom|price|rate|qty|stock|warehouse|tax|brand|tag|id$/i

const asDescriptionText = (value: unknown): string => {
  if (typeof value === "string" && value.trim()) return value.trim()
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === "string" ? entry.trim() : asDescriptionText(entry)))
      .filter(Boolean)
      .join("\n")
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    return asDescriptionText(record.content ?? record.text ?? record.html ?? record.value)
  }
  return ""
}

const pickFromRecord = (record: Record<string, unknown>): string => {
  for (const field of DESCRIPTION_FIELDS) {
    const text = asDescriptionText(record[field])
    if (text) return text
  }
  for (const [key, value] of Object.entries(record)) {
    if (SKIP_KEY.test(key)) continue
    if (!/desc|about|highlight|spec|content|detail/i.test(key)) continue
    const text = asDescriptionText(value)
    if (text) return text
  }
  return ""
}

export const resolveItemDescriptionRaw = (
  product: Record<string, unknown> | null | undefined
): string => {
  if (!product) return ""
  const direct = pickFromRecord(product)
  if (direct) return direct
  const nested = product.item
  if (nested && typeof nested === "object") {
    return pickFromRecord(nested as Record<string, unknown>)
  }
  return ""
}

const splitSentences = (text: string): string[] => {
  const parts = text
    .split(/(?<=[.!?])\s+|\n+|•|·|(?:\s+-\s+)/)
    .map((part) => part.trim().replace(/^[•·\-–]+\s*/, ""))
    .filter(Boolean)
  return parts.length > 0 ? parts : [text]
}

/**
 * Design 1 "About this item" bullets from ERP HTML/text.
 * Hidden only when there is no usable text.
 */
export const parseItemAboutBullets = (
  raw: string,
  _productName: string
): string[] => {
  const trimmed = raw.trim()
  if (!trimmed) return []

  const decoded = decodeHtmlEntities(trimmed)

  const fromListItems = [...decoded.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => toPlainText(match[1]))
    .filter(Boolean)

  let lines: string[]
  if (fromListItems.length > 0) {
    lines = fromListItems
  } else {
    const segments = decoded
      .split(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|\r?\n/gi)
      .map((segment) => toPlainText(segment.replace(/<[^>]+>/g, " ")))
      .map((segment) => segment.trim())
      .filter(Boolean)

    if (segments.length === 1) {
      lines = splitSentences(segments[0])
    } else if (segments.length > 1) {
      lines = segments
    } else {
      const plain = toPlainText(decoded)
      lines = plain ? splitSentences(plain) : []
    }
  }

  return lines.slice(0, 8)
}
