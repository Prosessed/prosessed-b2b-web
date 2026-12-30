/** Today's price for reordered lines; an old order's rate is never sent to the cart. */
import { resolveLineRate } from "@/lib/cart/rules"

type LineKey = { code: string; qty: number; uom?: string }
type Detail = Record<string, unknown> | null | undefined

/** Item lookups run a few at a time; bursts make the server answer 417. */
const BATCH = 4

export const repriceLines = async <T>(
  lines: T[],
  keyOf: (line: T) => LineKey,
  lookup: (itemCode: string) => Promise<Detail>
) => {
  const priced: Array<{ line: T; rate: number; uom: string }> = []
  const skipped: T[] = []
  for (let i = 0; i < lines.length; i += BATCH) {
    const results = await Promise.all(
      lines.slice(i, i + BATCH).map(async (line) => {
        const { code, qty, uom } = keyOf(line)
        const detail = await lookup(code).catch(() => null)
        const unit = String(uom || detail?.default_sales_uom || detail?.stock_uom || "Unit")
        return { line, uom: unit, rate: detail ? resolveLineRate(detail, unit, qty) : 0 }
      })
    )
    for (const result of results) {
      if (result.rate > 0) priced.push(result)
      else skipped.push(result.line)
    }
  }
  return { priced, skipped }
}
