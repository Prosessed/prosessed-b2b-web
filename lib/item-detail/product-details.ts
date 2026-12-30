import { resolveGstPercent } from "@/lib/item-detail/gst"

const asTrimmed = (value: unknown): string =>
  typeof value === "string" ? value.trim() : ""

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

/** Display tax as a percentage, e.g. "10%". */
export const formatItemTaxRate = (
  product: Record<string, unknown> | null | undefined
): string => {
  const percent = resolveGstPercent(product)
  return percent == null ? "N/A" : `${Number(percent.toFixed(2))}%`
}

const formatFactor = (factor: number): string =>
  Number.isInteger(factor) ? String(factor) : String(Number(factor.toFixed(2)))

const findUomFactor = (
  product: Record<string, unknown>,
  uom: string
): number | null => {
  const rows = Array.isArray(product.uoms) ? product.uoms : []
  const match = rows.find((row) => {
    if (!row || typeof row !== "object") return false
    return asTrimmed((row as { uom?: unknown }).uom).toLowerCase() === uom.toLowerCase()
  }) as { conversion_factor?: unknown } | undefined

  return asFiniteNumber(match?.conversion_factor)
}

export const resolveDefaultSellingUnit = (
  product: Record<string, unknown> | null | undefined
): string => {
  if (!product) return "N/A"
  return (
    asTrimmed(product.default_sales_uom) ||
    asTrimmed(product.uom) ||
    asTrimmed(product.stock_uom) ||
    "N/A"
  )
}

/** Pack size for the selected unit, e.g. "1200 Kg per Pallette". */
export const formatItemPackSize = (
  product: Record<string, unknown> | null | undefined,
  selectedUom?: string | null
): string => {
  if (!product) return "N/A"

  const sellingUnit = asTrimmed(selectedUom) || resolveDefaultSellingUnit(product)
  const stockUnit = asTrimmed(product.stock_uom) || sellingUnit
  if (sellingUnit === "N/A") return stockUnit || "N/A"

  const selectedMatchesDefault =
    sellingUnit.toLowerCase() === resolveDefaultSellingUnit(product).toLowerCase()
  const factor =
    findUomFactor(product, sellingUnit) ??
    (selectedMatchesDefault
      ? asFiniteNumber(product.default_sales_uom_conversion_factor)
      : null) ??
    (sellingUnit.toLowerCase() === stockUnit.toLowerCase() ? 1 : null)

  if (factor == null) return sellingUnit

  if (factor === 1 || stockUnit.toLowerCase() === sellingUnit.toLowerCase()) {
    return `${formatFactor(factor)} ${stockUnit}`
  }

  return `${formatFactor(factor)} ${stockUnit} per ${sellingUnit}`
}

export const resolveItemBrand = (
  product: Record<string, unknown> | null | undefined
): string => asTrimmed(product?.brand) || "-"

export type ProductDetailRow = {
  label: string
  value: string
}

export const buildProductDetailRows = (
  product: Record<string, unknown> | null | undefined,
  selectedUom?: string | null
): ProductDetailRow[] => [
  { label: "Item code", value: asTrimmed(product?.item_code) || "N/A" },
  { label: "Brand", value: resolveItemBrand(product) },
  { label: "Tax rate", value: formatItemTaxRate(product) },
  { label: "Pack size", value: formatItemPackSize(product, selectedUom) },
  { label: "Selling unit", value: resolveDefaultSellingUnit(product) },
]
