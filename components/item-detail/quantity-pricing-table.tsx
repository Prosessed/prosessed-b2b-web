"use client"

import { useEffect, useMemo, useRef } from "react"
import { cn } from "@/lib/utils"
import {
  formatTierRangeLabel,
  normalizeUomKey,
  sortTiersAscending,
  type QuantityPricing,
} from "@/lib/utils/pricing"
import { formatPrice } from "@/lib/utils/currency"

type QuantityPricingTableProps = {
  quantityPricing: QuantityPricing | undefined
  selectedUom: string | null | undefined
  qty: number
  currency?: string | null
  /** GST multiplier already applied to displayed rates (1 or 1+rate) */
  priceMultiplier?: number
  className?: string
}

type FlatTier = {
  key: string
  uom: string
  rangeLabel: string
  minQty: number
  rate: number
  applied: boolean
}

export const QuantityPricingTable = ({
  quantityPricing,
  selectedUom,
  qty,
  currency,
  priceMultiplier = 1,
  className,
}: QuantityPricingTableProps) => {
  const appliedRef = useRef<HTMLTableRowElement>(null)

  const rows = useMemo(() => {
    const uoms = quantityPricing?.uoms
    if (!Array.isArray(uoms)) return [] as FlatTier[]
    const sel = normalizeUomKey(selectedUom)
    const flat: FlatTier[] = []

    for (const row of uoms) {
      const tiers = sortTiersAscending(row.tiers)
      if (tiers.length === 0) continue
      const isSelectedUom = normalizeUomKey(row.uom) === sel
      let appliedMin: number | null = null
      if (isSelectedUom) {
        for (const t of tiers) {
          if (t.min_qty <= qty) appliedMin = t.min_qty
        }
      }
      tiers.forEach((tier, idx) => {
        flat.push({
          key: `${row.uom}-${tier.min_qty}-${idx}`,
          uom: idx === 0 ? row.uom : "",
          rangeLabel: formatTierRangeLabel(tiers, idx),
          minQty: tier.min_qty,
          rate: Number(tier.rate) || 0,
          applied: isSelectedUom && appliedMin != null && tier.min_qty === appliedMin,
        })
      })
    }
    return flat
  }, [quantityPricing, selectedUom, qty])

  useEffect(() => {
    appliedRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [qty, selectedUom, rows])

  if (rows.length === 0) return null

  const nextHint = (() => {
    const sel = normalizeUomKey(selectedUom)
    if (!sel || !quantityPricing?.uoms) return null
    const row = quantityPricing.uoms.find((u) => normalizeUomKey(u.uom) === sel)
    if (!row) return null
    const tiers = sortTiersAscending(row.tiers)
    const next = tiers.find((t) => t.min_qty > qty)
    if (next) {
      return `Add ${(next.min_qty - qty).toFixed(2).replace(/\.00$/, "")} more ${row.uom} for ${formatPrice(next.rate * priceMultiplier, currency)}`
    }
    if (tiers.length > 0) return "Best price applied"
    return null
  })()

  return (
    <div className={cn("space-y-2 min-w-0", className)}>
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-semibold m-0">Quantity pricing</h3>
        {nextHint ? (
          <p className="text-[12.5px] font-semibold text-[color:var(--brand)]" aria-live="polite">
            {nextHint}
          </p>
        ) : null}
      </div>

      <div className="qpt-scroll rounded-lg border border-[color:var(--marketplace-line)]">
        <div className="qpt-body-scroll" data-lenis-prevent>
          {/* Single table: Min. qty + Price scroll horizontally together; Unit column sticky (Design 1). */}
          <table className="qpt text-sm min-w-[min(100%,320px)] w-full">
            <thead className="sticky top-0 z-[3]">
              <tr className="bg-[color:var(--marketplace-field)] text-[color:var(--marketplace-muted)] text-xs">
                <th className="text-left font-semibold px-2.5 py-2 border-b border-[color:var(--marketplace-line)]">
                  Unit
                </th>
                <th className="text-left font-semibold px-2.5 py-2 border-b border-[color:var(--marketplace-line)] whitespace-nowrap">
                  Min. qty
                </th>
                <th className="text-right font-semibold px-2.5 py-2 border-b border-[color:var(--marketplace-line)] whitespace-nowrap">
                  Price
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.key}
                  ref={row.applied ? appliedRef : undefined}
                  className={cn(
                    "border-b border-[color:var(--marketplace-line)] last:border-0",
                    row.applied && "on bg-[color:var(--brand-soft)]"
                  )}
                >
                  <td className="px-2.5 py-2.5 whitespace-nowrap">{row.uom}</td>
                  <td className="px-2.5 py-2.5 whitespace-nowrap">
                    {row.rangeLabel}
                    {row.applied ? (
                      <span className="app ml-1.5 text-[11px] font-semibold text-[color:var(--brand)]" aria-live="polite">
                        ✓ Applied
                      </span>
                    ) : null}
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-bold text-[color:var(--brand)] whitespace-nowrap tabular-nums">
                    {formatPrice(row.rate * priceMultiplier, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
