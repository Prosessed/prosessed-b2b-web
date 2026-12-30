"use client"
import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Minus, Plus, ArrowLeft, Loader2, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react"
import { useItemDetails, useItemPricingRules, useMostBoughtItems } from "@/lib/api/hooks"
import { useCartContext } from "@/lib/cart/context"
import { useAuth } from "@/lib/auth/context"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { formatPrice } from "@/lib/utils/currency"
import { toPlainText } from "@/lib/utils/html"
import { parseTags } from "@/lib/utils/tags"
import { TagBadge } from "@/components/tag-badge"
import { WishlistButton } from "@/components/wishlist/wishlist-button"
import {
  getPriceDisplay,
  getQuantityPricingRow,
  getTierRate,
  isQuantityPricingEnabled,
  normalizeUomKey,
  resolveQuantityPrice,
  sortTiersAscending,
  type QuantityPricing,
} from "@/lib/utils/pricing"
import { findCartLineByItemCode } from "@/lib/cart/utils"
import { MAX_LINE_QTY, resolveLineRate } from "@/lib/cart/rules"
import type { CartItemResponse } from "@/lib/api/cart"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { ProductGallery } from "@/components/item-detail/product-gallery"
import { QuantityPricingTable } from "@/components/item-detail/quantity-pricing-table"
import { ItemRelatedSections } from "@/components/item-detail/item-related-sections"
import { resolveProductImageUrls } from "@/lib/item-detail/images"
import { resolveLastOrder } from "@/lib/item-detail/last-order"
import { parseItemAboutBullets, resolveItemDescriptionRaw } from "@/lib/item-detail/about"
import { buildProductDetailRows } from "@/lib/item-detail/product-details"
import {
  findMostBoughtRow,
  lastOrderFromPurchaseRow,
} from "@/lib/item-detail/purchase-history"
import { extractItems } from "@/lib/item-detail/related-items"
import {
} from "@/lib/item-detail/gst"
import {
  evaluateDealProgress,
  mergePricingRuleDetails,
  normalizePricingRules,
  resolvePricingRuleDetails,
  type PricingRuleDetail,
} from "@/lib/item-detail/schemes"

export default function ProductDetailPage() {
  const params = useParams()
  const router = useRouter()
  const itemCode = params.id as string
  const [selectedUom, setSelectedUom] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [note, setNote] = useState("")
  const [isSyncing, setIsSyncing] = useState(false)
  const skipCartSyncRef = useRef(false)
  const syncInFlightRef = useRef(false)
  /** The newest change made while a sync was running; applied when it finishes. */
  const queuedRef = useRef<{ qty: number; uom?: string | null } | null>(null)
  const applyRef = useRef<
    ((qty: number, options?: { uomOverride?: string | null }) => Promise<void>) | null
  >(null)
  const cartItemsRef = useRef<CartItemResponse[] | undefined>(undefined)
  const unitsRailRef = useRef<HTMLDivElement>(null)
  const dealsRailRef = useRef<HTMLDivElement>(null)

  const { user } = useAuth()
  const { addItem, cart, updateItem, removeItem, refreshCart } = useCartContext()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const { data, isLoading, error } = useItemDetails(itemCode, quantity)
  const { data: listedPricingRules } = useItemPricingRules(itemCode)
  const { data: mostBoughtData } = useMostBoughtItems(
    itemCode ? { page_size: 80, time_frame: "6 months" } : undefined
  )

  const product =
    data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, any>)
      : null
  const matchItemCode = String(product?.item_code ?? itemCode ?? "").trim() || itemCode

  cartItemsRef.current = cart?.items

  const resolveCartLine = useCallback((): CartItemResponse | null => {
    return findCartLineByItemCode(cartItemsRef.current, matchItemCode)
  }, [matchItemCode])

  const cartItem = useMemo(
    () => findCartLineByItemCode(cart?.items, matchItemCode),
    [cart?.items, matchItemCode]
  )

  useEffect(() => {
    if (product && process.env.NODE_ENV === "development") {
      const descKeys = Object.keys(product).filter((key) =>
        /desc|about|highlight|spec|detail|content/i.test(key)
      )
      console.log("[Product Detail] Product data:", {
        item_code: product.item_code,
        item_name: product.item_name,
        default_sales_uom: product.default_sales_uom,
        quantity_pricing_enabled: isQuantityPricingEnabled(product.quantity_pricing),
        uoms: product.uoms?.length || 0,
        descriptionFields: Object.fromEntries(
          descKeys.map((key) => [key, (product as Record<string, unknown>)[key]])
        ),
      })
    }
  }, [product])

  useEffect(() => {
    setSelectedUom(null)
    setQuantity(1)
    setNote("")
    skipCartSyncRef.current = false
  }, [itemCode])

  useEffect(() => {
    if (!product?.item_name) return
    const prev = document.title
    document.title = `${toPlainText(product.item_name)} | B2B Commerce`
    return () => {
      document.title = prev
    }
  }, [product?.item_name])

  useEffect(() => {
    if (skipCartSyncRef.current || !cartItem) return
    setQuantity(cartItem.qty)
    if (cartItem.uom) {
      setSelectedUom(cartItem.uom)
    }
    if (cartItem.custom_quotation_item_details) {
      setNote(cartItem.custom_quotation_item_details)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional field-level deps
  }, [cartItem?.name, cartItem?.qty, cartItem?.uom, cartItem?.custom_quotation_item_details])

  const defaultUom = useMemo(() => {
    if (!product) return null
    return (
      product.default_sales_uom ||
      product.uom ||
      product.stock_uom ||
      product.uoms?.[0]?.uom ||
      null
    )
  }, [product])

  useEffect(() => {
    if (selectedUom || !defaultUom) return
    setSelectedUom(defaultUom)
  }, [defaultUom, selectedUom])

  const effectiveUom = selectedUom || defaultUom

  const quantityPricing = product?.quantity_pricing as QuantityPricing | undefined
  const quantityPricingEnabled = isQuantityPricingEnabled(quantityPricing)

  const currentUom = useMemo(() => {
    if (!product?.uoms || !Array.isArray(product.uoms) || product.uoms.length === 0) return null
    if (!effectiveUom) return null
    const key = normalizeUomKey(effectiveUom)
    return product.uoms.find((u: any) => normalizeUomKey(u?.uom) === key) || null
  }, [product?.uoms, effectiveUom])

  const quantityPrice = useMemo(
    () =>
      resolveQuantityPrice({
        quantityPricing,
        selectedUom: effectiveUom,
        qty: quantity,
      }),
    [quantityPricing, effectiveUom, quantity]
  )

  const fallbackRate = useMemo(
    () => (product ? resolveLineRate(product, effectiveUom, quantity) : 0),
    [product, effectiveUom, quantity]
  )

  const sellPriceEx = quantityPrice?.sellPrice ?? fallbackRate
  const baseRateEx = quantityPrice?.baseRate ?? fallbackRate
  const showStrikethrough = quantityPrice?.showStrikethrough ?? false
  // Prices are shown as in the price list. GST is worked out in the cart.
  const sellPrice = sellPriceEx
  const baseRate = baseRateEx
  const chargedUnitRateEx =
    cartItem && Number(cartItem.rate) > 0 ? Number(cartItem.rate) : sellPriceEx
  const previewTotalEx = sellPriceEx * quantity
  const previewTotal = previewTotalEx
  const chargedTotalEx = chargedUnitRateEx * (cartItem?.qty ?? quantity)
  const chargedTotal = chargedTotalEx
  const cartValueEx = (cart?.items || []).reduce(
    (sum, line) => sum + Number(line.rate || 0) * Number(line.qty || 0),
    0
  )
  const orderValueEx = cartValueEx + previewTotalEx
  const deals = useMemo(() => {
    const fromItem = resolvePricingRuleDetails(product as Record<string, unknown> | undefined)
    const fromList = (listedPricingRules || []) as PricingRuleDetail[]
    const rows = mergePricingRuleDetails(fromList, fromItem)
    if (process.env.NODE_ENV === "development" && product) {
      const keys = Object.keys(product).filter((key) =>
        /pric|offer|scheme|promo|rule|discount/i.test(key)
      )
      console.log("[Product Detail] Pricing/offer fields:", {
        item_code: product.item_code,
        keys,
        fromItemCount: fromItem.length,
        fromListCount: fromList.length,
        resolvedCount: rows.length,
        sample: rows.slice(0, 3),
      })
    }
    return normalizePricingRules(rows)
  }, [product, listedPricingRules])
  const dealProgress = useMemo(
    () =>
      evaluateDealProgress({
        deals,
        selectedUom: effectiveUom,
        qty: quantity,
        orderValueEx,
      }),
    [deals, effectiveUom, quantity, orderValueEx]
  )
  const lastOrder = useMemo(() => {
    const fromItem = resolveLastOrder(product as Record<string, unknown> | undefined)
    if (fromItem) return fromItem
    const row = findMostBoughtRow(extractItems(mostBoughtData), matchItemCode)
    return lastOrderFromPurchaseRow(row)
  }, [product, mostBoughtData, matchItemCode])
  const aboutBullets = useMemo(() => {
    if (!product) return [] as string[]
    const name = toPlainText(product.item_name)
    return parseItemAboutBullets(
      resolveItemDescriptionRaw(product as Record<string, unknown>),
      name
    )
  }, [product])
  const productDetailRows = useMemo(
    () => buildProductDetailRows(product as Record<string, unknown> | undefined, effectiveUom),
    [product, effectiveUom]
  )
  const imageUrls = useMemo(
    () => resolveProductImageUrls(product as Record<string, unknown> | null | undefined),
    [product]
  )

  const stockForSelectedUom = useMemo(() => {
    const fromUom = Number(currentUom?.actual_qty_based_on_uom)
    if (Number.isFinite(fromUom)) return fromUom
    if (!product?.uoms?.length) {
      const fromProduct = Number(product?.actual_qty)
      return Number.isFinite(fromProduct) ? fromProduct : null
    }
    return null
  }, [currentUom, product?.actual_qty, product?.uoms?.length])

  const applyQuantityToCart = useCallback(
    async (
      targetQty: number,
      options?: { uomOverride?: string | null }
    ) => {
      if (!user || !product) return
      if (syncInFlightRef.current) {
        queuedRef.current = { qty: targetQty, uom: options?.uomOverride ?? effectiveUom }
        return
      }

      const qty = Math.min(MAX_LINE_QTY, Math.max(0, Math.floor(targetQty)))
      const uom =
        options?.uomOverride ||
        effectiveUom ||
        product.default_sales_uom ||
        product.uom ||
        product.stock_uom
      const notePayload = note.trim() ? { custom_quotation_item_details: note.trim() } : {}

      // Price the unit being applied, which may not be the one rendered.
      const previewRate = resolveLineRate(product, uom, qty)

      if (qty > 0 && previewRate <= 0) {
        toast.error("Price unavailable for this unit.")
        const current = resolveCartLine()
        if (current?.uom) setSelectedUom(current.uom)
        return
      }

      if (!uom) {
        console.error(`Cannot sync item ${product.item_code}: Missing UOM`)
        return
      }

      if (!resolvedWarehouse) {
        console.error(`Cannot sync item ${product.item_code}: Missing warehouse`)
        return
      }

      syncInFlightRef.current = true
      skipCartSyncRef.current = true
      setIsSyncing(true)
      try {
        const line = resolveCartLine()

        if (line) {
          if (qty < 1) {
            await removeItem(line.name)
            setQuantity(1)
            return
          }
          // A rate is sent only for a new unit or tiered pricing; otherwise the server prices it.
          const reprice = line.uom !== uom || isQuantityPricingEnabled(product.quantity_pricing)
          await updateItem(line.name, {
            qty,
            uom,
            ...(reprice ? { rate: previewRate } : {}),
            ...notePayload,
          })
          setQuantity(qty)
          await refreshCart()
          return
        }

        if (qty < 1) {
          setQuantity(1)
          return
        }

        await addItem({
          item_code: product.item_code,
          qty,
          rate: previewRate,
          warehouse: resolvedWarehouse,
          uom,
          ...notePayload,
        })
        setQuantity(qty)
        await refreshCart()
      } catch (err) {
        console.error("Failed to sync cart:", err)
        toast.error(err instanceof Error ? err.message : "Could not update cart.")
      } finally {
        syncInFlightRef.current = false
        skipCartSyncRef.current = false
        setIsSyncing(false)
        const queued = queuedRef.current
        queuedRef.current = null
        // Let the cart re-render first so the next change sees the saved line.
        if (queued) {
          setTimeout(() => void applyRef.current?.(queued.qty, { uomOverride: queued.uom }), 0)
        }
      }
    },
    [
      user,
      product,
      effectiveUom,
      note,
      resolvedWarehouse,
      resolveCartLine,
      addItem,
      updateItem,
      removeItem,
      refreshCart,
    ]
  )

  applyRef.current = applyQuantityToCart

  const handleIncrement = () => {
    const next = Math.min(MAX_LINE_QTY, quantity + 1)
    setQuantity(next)
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(next)
    }
  }

  const handleDecrement = () => {
    const line = resolveCartLine() ?? cartItem
    if (line && quantity <= 1) {
      void applyQuantityToCart(0)
      return
    }
    const next = Math.max(1, quantity - 1)
    setQuantity(next)
    if (line) {
      void applyQuantityToCart(next)
    }
  }

  const handleQuantityInputChange = (raw: string) => {
    const parsed = Math.min(MAX_LINE_QTY, Math.max(1, Number.parseInt(raw, 10) || 1))
    setQuantity(parsed)
  }

  const handleQuantityCommit = () => {
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(quantity)
    }
  }

  const handleAddToCart = () => {
    void applyQuantityToCart(quantity)
  }

  const handleUomChange = (nextUom: string) => {
    setSelectedUom(nextUom)
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(quantity, { uomOverride: nextUom })
    }
  }

  const handleReorder = () => {
    if (!lastOrder) return
    setSelectedUom(lastOrder.uom)
    setQuantity(lastOrder.qty)
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(lastOrder.qty, { uomOverride: lastOrder.uom })
    }
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8" aria-busy="true" aria-live="polite">
        <div className="grid gap-8 lg:grid-cols-2">
          <Skeleton className="aspect-square w-full" aria-label="Loading product" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-12 w-40" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <AlertCircle className="h-12 w-12 text-destructive" />
          <h2 className="text-2xl font-bold">Product not found</h2>
          <Button onClick={() => router.back()} className="min-h-11">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </div>
      </div>
    )
  }

  const perUnit = effectiveUom || ""
  const productName = toPlainText(product.item_name)
  const tags = parseTags(product.tags)
  const hasMultipleUoms = Array.isArray(product.uoms) && product.uoms.length > 0
  const hasQuantityPricingTable =
    quantityPricingEnabled &&
    Array.isArray(quantityPricing?.uoms) &&
    quantityPricing.uoms.some((row) => sortTiersAscending(row.tiers).length > 0)
  const lowestTierMinQty =
    quantityPrice && quantityPrice.tiers.length > 0
      ? Math.min(...quantityPrice.tiers.map((t) => Number(t.min_qty)))
      : null
  const qtyBelowLowestTier =
    quantityPricingEnabled &&
    lowestTierMinQty != null &&
    Number.isFinite(lowestTierMinQty) &&
    quantity < lowestTierMinQty

  const displayTotal = cartItem ? chargedTotal : previewTotal
  const addDisabled =
    isSyncing || (!cartItem && sellPriceEx <= 0) || !resolvedWarehouse
  const addLabel = isSyncing
    ? cartItem
      ? "Updating..."
      : "Adding..."
    : cartItem
      ? `In Cart — ${formatPrice(chargedTotal, user?.defaultCurrency)}`
      : sellPriceEx <= 0
        ? "Price unavailable"
        : !resolvedWarehouse
          ? "Warehouse required"
          : "Add to cart"
  const stepperDisabled = isSyncing

  const renderPriceBlock = () => {
    if (quantityPricingEnabled && quantityPrice && sellPriceEx > 0) {
      return (
        <div className="space-y-1">
          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
            {showStrikethrough ? (
              <>
                <span className="text-base text-muted-foreground line-through">
                  {formatPrice(baseRate, user?.defaultCurrency)}
                </span>
                <span className="d1-amt">
                  {formatPrice(sellPrice, user?.defaultCurrency)}
                </span>
              </>
            ) : (
              <span className="d1-amt">
                {formatPrice(sellPrice, user?.defaultCurrency)}
              </span>
            )}
            {perUnit ? <span className="text-muted-foreground text-sm">per {perUnit}</span> : null}
          </div>
          {showStrikethrough ? (
            <p className="text-[12.5px] font-semibold text-[color:var(--brand)]" aria-live="polite">
              Quantity price applied
            </p>
          ) : null}
          {cartItem && Number(cartItem.rate) > 0 && Number(cartItem.rate) !== sellPriceEx && (
            <p className="text-xs text-muted-foreground">
              Cart charged rate: {formatPrice(Number(cartItem.rate), user?.defaultCurrency)}{" "}
              (final, ex GST)
            </p>
          )}
          {qtyBelowLowestTier && (
            <p className="text-xs text-muted-foreground">
              Showing base rate — qty is below the lowest pricing tier.
            </p>
          )}
        </div>
      )
    }

    if (quantityPricingEnabled && !quantityPrice) {
      return (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            No quantity pricing for {perUnit || "this UOM"}.{" "}
            {sellPriceEx > 0
              ? `Showing ${formatPrice(sellPrice, user?.defaultCurrency)}.`
              : "Price unavailable for this unit."}
          </p>
        </div>
      )
    }

    const display = getPriceDisplay({
      basePrice: Number(sellPriceEx ?? 0),
      currency: user?.defaultCurrency,
      marginInfo: product.customer_price_margin,
    })

    if (display.kind === "hidden") {
      return (
        <p className="text-sm text-muted-foreground">
          Pricing available on request. Please contact us for a quote.
        </p>
      )
    }

    if (display.kind === "range") {
      return (
        <div className="space-y-1">
          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
            <span className="d1-amt">
              {display.minLabel} - {display.maxLabel}
            </span>
            {perUnit ? <span className="text-muted-foreground text-sm">per {perUnit}</span> : null}
          </div>
        </div>
      )
    }

    return (
      <div className="space-y-1">
        <div className="flex items-baseline gap-2 flex-wrap min-w-0">
          <span className="d1-amt">
            {display.label}
          </span>
          {perUnit ? <span className="text-muted-foreground text-sm">per {perUnit}</span> : null}
        </div>
      </div>
    )
  }

  const renderQuantityStepper = (compact = false) => (
    <div className={cn("d1-stepper", compact && "shrink-0")}>
      <button
        type="button"
        onClick={handleDecrement}
        className="focus-brand"
        disabled={(!cartItem && quantity <= 1) || stepperDisabled}
        aria-label="Decrease quantity"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        value={quantity}
        onChange={(e) => handleQuantityInputChange(e.target.value)}
        onBlur={handleQuantityCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            if (cartItem) {
              handleQuantityCommit()
            } else {
              handleAddToCart()
            }
          }
          if (e.key === "ArrowUp") {
            e.preventDefault()
            handleIncrement()
          }
          if (e.key === "ArrowDown") {
            e.preventDefault()
            handleDecrement()
          }
        }}
        className="focus-brand [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        min="1"
        disabled={stepperDisabled}
        aria-label="Quantity"
      />
      <button
        type="button"
        onClick={handleIncrement}
        className="focus-brand"
        disabled={stepperDisabled}
        aria-label="Increase quantity"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  )

  const renderUomSelector = () => {
    if (!hasMultipleUoms) return null
    const rail = product.uoms.length > 3
    const formatUomPrice = (uom: { uom: string; price_list_rate?: number }) => {
      const qpRow = getQuantityPricingRow(quantityPricing, uom.uom)
      const uomSellPrice =
        quantityPricingEnabled && qpRow
          ? getTierRate(qpRow.tiers, quantity, Number(qpRow.base_rate) || 0)
          : Number(uom.price_list_rate ?? 0)
      const display = getPriceDisplay({
        basePrice: uomSellPrice,
        currency: user?.defaultCurrency,
        marginInfo: product.customer_price_margin,
      })
      if (display.kind === "hidden") return "Price on Request"
      if (display.kind === "range") return `${display.minLabel} - ${display.maxLabel}`
      return display.label
    }

    const handleScrollUnits = (direction: 1 | -1) => {
      const track = unitsRailRef.current
      if (!track) return
      track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: "smooth" })
    }

    return (
      <div className="min-w-0">
        <div className="d1-dhead">
          <h3>Select Unit of Measurement</h3>
          {rail ? (
            <span className="d1-dnav">
              <button
                type="button"
                className="focus-brand"
                aria-label="Previous units"
                onClick={() => handleScrollUnits(-1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                className="focus-brand"
                aria-label="More units"
                onClick={() => handleScrollUnits(1)}
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </span>
          ) : null}
        </div>
        <div
          ref={unitsRailRef}
          className={cn("d1-units", rail && "rail")}
          role="radiogroup"
          aria-label="Unit of measurement"
        >
          {product.uoms.map((uom: { uom: string; conversion_factor?: number; price_list_rate?: number }) => {
            const isSelected = normalizeUomKey(effectiveUom) === normalizeUomKey(uom.uom)
            const conv =
              uom.conversion_factor && Number(uom.conversion_factor) !== 1
                ? `Conv. ${uom.conversion_factor}x`
                : "\u00a0"
            return (
              <button
                key={uom.uom}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={cn("d1-unit focus-brand", isSelected && "sel")}
                onClick={() => handleUomChange(uom.uom)}
              >
                <span className="un">{uom.uom}</span>
                <span className="us">{conv}</span>
                <span className="up">{formatUomPrice(uom)}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const renderOffers = () => {
    if (dealProgress.length === 0) return null
    const handleScrollDeals = (direction: 1 | -1) => {
      const track = dealsRailRef.current
      if (!track) return
      track.scrollBy({ left: direction * 182, behavior: "smooth" })
    }
    return (
      <div className="deals min-w-0 mb-5">
        <div className="d1-dhead">
          <h3>Offers & schemes</h3>
          {dealProgress.length > 1 ? (
            <span className="d1-dnav">
              <button
                type="button"
                className="focus-brand"
                aria-label="Previous offers"
                onClick={() => handleScrollDeals(-1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                type="button"
                className="focus-brand"
                aria-label="More offers"
                onClick={() => handleScrollDeals(1)}
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            </span>
          ) : null}
        </div>
        <div ref={dealsRailRef} className="d1-drail">
          {dealProgress.map(({ deal, applied: on, statusText }) => {
            const body = deal.description || deal.title
            return (
              <div key={deal.id} className={cn("d1-dcard", on && "on")}>
                <b>{deal.kind === "scheme" ? "Scheme" : "Offer"}</b>
                <p title={body}>{body}</p>
                {statusText ? <span className="dst">{statusText}</span> : null}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const formatAppliedDealText = (deal: (typeof dealProgress)[number]["deal"]) => {
    const base = deal.description || deal.title
    if (deal.kind !== "offer" || deal.pct == null || !(deal.pct > 0)) return base
    if (!(orderValueEx > 0)) return base
    const saved = (orderValueEx * deal.pct) / 100
    if (!Number.isFinite(saved) || saved <= 0) return base
    return `${base} · you save ${formatPrice(saved, user?.defaultCurrency)}`
  }

  const renderAppliedSchemes = () => {
    const applied = dealProgress.filter((d) => d.relevant && d.applied)
    if (applied.length === 0) return null
    return (
      <div className="sch-apps" aria-live="polite">
        {applied.map(({ deal }) => (
          <div
            key={`app-${deal.id}`}
            className="sch app"
            role="status"
            aria-label={`${deal.kind === "scheme" ? "Scheme" : "Offer"} applied`}
          >
            <b>✓ {deal.kind === "scheme" ? "Scheme" : "Offer"} applied</b>
            <span>{formatAppliedDealText(deal)}</span>
          </div>
        ))}
      </div>
    )
  }

  const renderQuantityPricing = () => {
    if (!hasQuantityPricingTable) return null
    return (
      <QuantityPricingTable
        quantityPricing={quantityPricing}
        selectedUom={effectiveUom}
        qty={quantity}
        currency={user?.defaultCurrency}
      />
    )
  }

  const renderLastOrdered = () => {
    if (!lastOrder) return null
    return (
      <div className="d1-lastbuy">
        <div className="lbt flex-1 min-w-0">
          <b className="block text-[13.5px]">
            Last ordered: {lastOrder.qty} × {lastOrder.uom}
          </b>
          <span className="text-[12.5px]">
            {lastOrder.dateLabel}
            {lastOrder.cadenceLabel ? (
              <>
                {" · "}
                <em className="not-italic font-semibold">
                  {lastOrder.cadenceLabel}
                </em>
              </>
            ) : null}
          </span>
        </div>
        <button type="button" className="reorder focus-brand" onClick={handleReorder}>
          Reorder
        </button>
      </div>
    )
  }

  const renderAboutAndInfo = () => (
    <div className="mt-5 mb-5 min-w-0">
      {aboutBullets.length > 0 ? (
        <section className="d1-about mb-6 min-w-0">
          <h3 className="mb-2 text-base font-bold text-[var(--marketplace-text)]">
            Description
          </h3>
          <ul className="list-disc pl-[18px]">
            {aboutBullets.map((line) => (
              <li key={line} className="break-words list-disc">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="mb-1 text-base font-bold text-[var(--marketplace-text)]">
          Product details
        </h3>
        <dl className="m-0">
          {productDetailRows.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-[148px_1fr] items-center gap-3 border-b border-[var(--marketplace-line)] py-1.5"
            >
              <dt className="text-sm text-[var(--marketplace-muted)]">{row.label}</dt>
              <dd className="m-0 text-sm text-[var(--marketplace-text)]">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )

  const renderNoteField = () => (
    <div className="space-y-2 min-w-0">
      <Label htmlFor="note" className="text-sm font-semibold">
        Add Note (Optional)
      </Label>
      <Textarea
        id="note"
        placeholder="Special instructions, delivery preferences, etc."
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="min-h-[72px] rounded-lg resize-y"
      />
    </div>
  )

  const renderAddButton = (className?: string) => (
    <button
      type="button"
      className={cn(
        "btn-brand-primary focus-brand w-full min-h-[46px] text-[15px] cursor-pointer inline-flex items-center justify-center gap-2",
        cartItem && "btn-brand-outline bg-transparent",
        className
      )}
      onClick={handleAddToCart}
      disabled={addDisabled}
      aria-label={addLabel}
    >
      {isSyncing ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          {cartItem ? "Updating..." : "Adding..."}
        </>
      ) : (
        addLabel
      )}
    </button>
  )

  return (
    <div className="pb-28 xl:pb-10 min-w-0 bg-[color:var(--marketplace-bg)]">
      <div className="container mx-auto px-3 sm:px-4 pt-2 pb-2 max-w-[1240px] min-w-0">
      <nav className="pd-bc" aria-label="Breadcrumb">
        <button
          type="button"
          onClick={() => router.back()}
          className="back focus-brand inline-flex items-center gap-1.5 min-h-8 py-1 bg-transparent border-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        {product.item_group ? (
          <>
            <span className="text-[color:var(--marketplace-muted)] px-1" aria-hidden="true">
              |
            </span>
            <Link
              href={`/category/${encodeURIComponent(product.item_group)}`}
              className="focus-brand"
            >
              {product.item_group}
            </Link>
            <span className="sep" aria-hidden="true">
              ›
            </span>
          </>
        ) : (
          <span className="sep" aria-hidden="true">
            ›
          </span>
        )}
        <span className="cur" title={productName}>
          {productName}
        </span>
      </nav>

      <div
        className={cn(
          "d1 min-w-0 rounded-[10px] border border-[color:var(--marketplace-line)] bg-[color:var(--marketplace-panel)] p-4 sm:p-[26px]",
          "grid grid-cols-1 gap-[22px]",
          "min-[1060px]:grid-cols-[minmax(0,5fr)_minmax(0,4.6fr)_290px] min-[1060px]:gap-[30px] min-[1060px]:items-start"
        )}
      >
        <div className="min-w-0 min-[1060px]:self-start min-[1060px]:sticky min-[1060px]:top-[76px]">
          <ProductGallery
            images={imageUrls}
            alt={productName || "Product image"}
            className="mx-auto w-full max-w-[220px] sm:max-w-[360px] min-[1060px]:max-w-none"
          />
        </div>

        <section className="min-w-0">
          <h1 className="text-[22px] min-[600px]:text-[25px] font-bold leading-[1.25] tracking-[-0.01em] break-words mt-0 mb-0.5">
            {productName}
          </h1>

          <div className="d1-ihead mb-1">
            {product.item_code ? (
              <p className="d1-icode m-0 min-w-0">
                Item code: <b>{product.item_code}</b>
              </p>
            ) : (
              <span />
            )}
            {stockForSelectedUom != null ? (
              <p className={cn("d1-avail", stockForSelectedUom > 0 ? "" : "out")}>
                {stockForSelectedUom > 0 ? "In stock" : "Out of stock"}
              </p>
            ) : null}
          </div>

          {tags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 mb-2" aria-label="Product tags">
              {tags.map((tagLabel) => (
                <TagBadge key={tagLabel} tag={tagLabel} variant="chip" />
              ))}
            </div>
          ) : null}

          <WishlistButton
            itemCode={String(product.item_code || "")}
            itemName={productName}
            variant="inline"
            className="mt-2 mb-3"
          />

          <div className="d1-pr min-w-0">{renderPriceBlock()}</div>
          {renderLastOrdered()}
          {renderOffers()}
          {renderUomSelector()}
          {renderQuantityPricing()}
          {renderAboutAndInfo()}

          <div className="min-[1060px]:hidden mt-5 space-y-5">
            <div>
              <h3 className="text-[13px] font-semibold mb-2">Quantity</h3>
              {renderQuantityStepper()}
            </div>
            {renderAppliedSchemes()}
            {renderNoteField()}
          </div>
        </section>

        <aside className="d1-buy hidden min-[1060px]:flex min-w-0">
          <div>
            <h3 className="text-[13px] font-semibold mb-2">Quantity</h3>
            {renderQuantityStepper()}
          </div>
          {renderAppliedSchemes()}
          {renderNoteField()}
          <div className="d1-buy-tot" aria-live="polite">
            <span>Total</span>
            <b>{formatPrice(displayTotal, user?.defaultCurrency)}</b>
          </div>
          {renderAddButton()}
        </aside>
      </div>

      <ItemRelatedSections
        currentItemCode={product.item_code || itemCode}
        itemName={productName}
        category={
          (typeof product.item_group === "string" && product.item_group.trim()) ||
          (typeof product.item_group_name === "string" &&
            product.item_group_name.trim()) ||
          null
        }
      />
      </div>

      {/* Mobile sticky bottom bar (<1060) */}
      <div
        className="min-[1060px]:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[color:var(--marketplace-line)] bg-[color:var(--marketplace-panel)]/95 backdrop-blur supports-backdrop-filter:bg-[color:var(--marketplace-panel)]/90 shadow-[0_-6px_16px_rgba(16,24,40,0.08)]"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <div className="container mx-auto max-w-[1240px] px-3 sm:px-4 pt-3 flex items-center gap-3 min-w-0">
          <div className="flex flex-col leading-tight text-muted-foreground text-xs shrink-0 min-w-0" aria-live="polite">
            <span>Total</span>
            <span className="text-lg font-bold text-foreground truncate">
              {formatPrice(displayTotal, user?.defaultCurrency)}
            </span>
          </div>
          {renderQuantityStepper(true)}
          <div className="flex-1 min-w-0">{renderAddButton("flex-1")}</div>
        </div>
      </div>
    </div>
  )
}
