"use client"
import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Badge } from "@/components/ui/badge"
import { Minus, Plus, ArrowLeft, Loader2, AlertCircle } from "lucide-react"
import { useItemDetails } from "@/lib/api/hooks"
import { useCartContext } from "@/lib/cart/context"
import { useCartDrawer } from "@/lib/cart/drawer-context"
import { useAuth } from "@/lib/auth/context"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { getApiBaseUrl } from "@/lib/api/client"
import { formatPrice } from "@/lib/utils/currency"
import { toPlainText } from "@/lib/utils/html"
import { getDisplayImageUrl, getFirstImageUrl } from "@/lib/utils/image-url"
import { parseTags } from "@/lib/utils/tags"
import { TagBadge } from "@/components/tag-badge"
import {
  formatTierRangeLabel,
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
import type { CartItemResponse } from "@/lib/api/cart"
import { motion } from "framer-motion"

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
  const cartItemsRef = useRef<CartItemResponse[] | undefined>(undefined)

  const { user } = useAuth()
  const { addItem, cart, updateItem, removeItem, refreshCart } = useCartContext()
  const { openDrawer } = useCartDrawer()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const { data, isLoading, error } = useItemDetails(itemCode, quantity)

  const product = data
  const matchItemCode = product?.item_code ?? itemCode

  cartItemsRef.current = cart?.items

  const resolveCartLine = useCallback((): CartItemResponse | null => {
    return findCartLineByItemCode(cartItemsRef.current, matchItemCode)
  }, [matchItemCode])

  const cartItem = useMemo(
    () => findCartLineByItemCode(cart?.items, matchItemCode),
    [cart?.items, matchItemCode]
  )

  // Debug logging
  useEffect(() => {
    if (product && process.env.NODE_ENV === "development") {
      console.log("[Product Detail] Product data:", {
        item_code: product.item_code,
        item_name: product.item_name,
        default_sales_uom: product.default_sales_uom,
        quantity_pricing_enabled: isQuantityPricingEnabled(product.quantity_pricing),
        uoms: product.uoms?.length || 0,
      })
    }
  }, [product])

  // Reset state when itemCode changes
  useEffect(() => {
    setSelectedUom(null)
    setQuantity(1)
    setNote("")
    skipCartSyncRef.current = false
  }, [itemCode])

  // Keep detail quantity in sync with cart (e.g. after edits elsewhere).
  // Depend on stable cart line fields (not the whole cartItem object) to avoid
  // re-syncing when the cart array is rebuilt with identical values.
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

  // Step 1 — default UOM from default_sales_uom (not top-level price snapshot)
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

  // Prefer state; fall back synchronously so first paint doesn't use a null UOM
  const effectiveUom = selectedUom || defaultUom

  const quantityPricing = product?.quantity_pricing as QuantityPricing | undefined
  const quantityPricingEnabled = isQuantityPricingEnabled(quantityPricing)

  const currentUom = useMemo(() => {
    if (!product?.uoms || !Array.isArray(product.uoms) || product.uoms.length === 0) return null
    if (!effectiveUom) return null
    const key = normalizeUomKey(effectiveUom)
    // Exact UOM only — do not fall back to uoms[0] (wrong stock/price for selected unit)
    return product.uoms.find((u: any) => normalizeUomKey(u?.uom) === key) || null
  }, [product?.uoms, effectiveUom])

  // Preview-only sell price: quantity_pricing when enabled; otherwise legacy UOM/list rate
  const quantityPrice = useMemo(
    () =>
      resolveQuantityPrice({
        quantityPricing,
        selectedUom: effectiveUom,
        qty: quantity,
      }),
    [quantityPricing, effectiveUom, quantity]
  )

  const fallbackRate = useMemo(() => {
    // When QP is enabled, ignore top-level rate / price_list_rate snapshots
    if (quantityPricingEnabled) {
      if (currentUom?.price_list_rate != null) {
        const uomRate = Number(currentUom.price_list_rate)
        if (Number.isFinite(uomRate) && uomRate > 0) return uomRate
      }
      return 0
    }
    if (currentUom?.price_list_rate != null) {
      const uomRate = Number(currentUom.price_list_rate)
      if (Number.isFinite(uomRate) && uomRate > 0) return uomRate
    }
    if (product?.price_list_rate != null) {
      const listRate = Number(product.price_list_rate)
      if (Number.isFinite(listRate) && listRate > 0) return listRate
    }
    return 0
  }, [currentUom, product, quantityPricingEnabled])

  const sellPrice = quantityPrice?.sellPrice ?? fallbackRate
  const baseRate = quantityPrice?.baseRate ?? fallbackRate
  const showStrikethrough = quantityPrice?.showStrikethrough ?? false
  // Local calculation is preview only; once in cart, charged rate comes from cart API
  const chargedUnitRate =
    cartItem && Number(cartItem.rate) > 0 ? Number(cartItem.rate) : sellPrice
  const previewTotal = sellPrice * quantity
  const chargedTotal = chargedUnitRate * (cartItem?.qty ?? quantity)

  const stockForSelectedUom = useMemo(() => {
    const fromUom = Number(currentUom?.actual_qty_based_on_uom)
    if (Number.isFinite(fromUom)) return fromUom
    // Only use product-level stock when no UOM-specific stock exists and we have no UOM list
    if (!product?.uoms?.length) {
      const fromProduct = Number(product?.actual_qty)
      return Number.isFinite(fromProduct) ? fromProduct : null
    }
    return null
  }, [currentUom, product?.actual_qty, product?.uoms?.length])

  const applyQuantityToCart = useCallback(
    async (
      targetQty: number,
      options?: { openDrawerOnFirstAdd?: boolean; uomOverride?: string | null }
    ) => {
      if (!user || !product || syncInFlightRef.current) return

      const qty = Math.max(0, Math.floor(targetQty))
      const uom =
        options?.uomOverride ||
        effectiveUom ||
        product.default_sales_uom ||
        product.uom ||
        product.stock_uom
      const notePayload = note.trim() ? { custom_quotation_item_details: note.trim() } : {}

      // Preview rate only — cart API response rate is the source of truth after add/update.
      const previewRate =
        resolveQuantityPrice({
          quantityPricing: product.quantity_pricing,
          selectedUom: uom,
          qty: Math.max(1, qty),
        })?.sellPrice ?? fallbackRate

      if (!Number.isFinite(previewRate) || previewRate <= 0) {
        console.error(`Cannot sync item ${product.item_code}: Invalid preview rate (${previewRate})`)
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
          await updateItem(line.name, {
            qty,
            uom,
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

        const shouldAutoOpenCart = options?.openDrawerOnFirstAdd ?? (cart?.items?.length ?? 0) === 0
        await addItem({
          item_code: product.item_code,
          qty,
          // Sent only because cart API requires a rate field; backend cart rate is final.
          rate: previewRate,
          warehouse: resolvedWarehouse,
          uom,
          ...notePayload,
        })
        setQuantity(qty)
        await refreshCart()
        if (shouldAutoOpenCart) {
          openDrawer()
        }
      } catch (error) {
        console.error("Failed to sync cart:", error)
      } finally {
        skipCartSyncRef.current = false
        syncInFlightRef.current = false
        setIsSyncing(false)
      }
    },
    [
      user,
      product,
      fallbackRate,
      effectiveUom,
      note,
      cart?.items?.length,
      resolvedWarehouse,
      resolveCartLine,
      addItem,
      updateItem,
      removeItem,
      refreshCart,
      openDrawer,
    ]
  )

  const handleIncrement = () => {
    const next = quantity + 1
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
    const parsed = Math.max(1, Number.parseInt(raw, 10) || 1)
    setQuantity(parsed)
  }

  const handleQuantityCommit = () => {
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(quantity)
    }
  }

  const handleAddToCart = () => {
    void applyQuantityToCart(quantity, { openDrawerOnFirstAdd: true })
  }

  const handleUomChange = (nextUom: string) => {
    setSelectedUom(nextUom)
    if (resolveCartLine() || cartItem) {
      void applyQuantityToCart(quantity, { uomOverride: nextUom })
    }
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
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
          <Button onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </div>
      </div>
    )
  }

  const perUnit = effectiveUom || ""
  const lowestTierMinQty =
    quantityPrice && quantityPrice.tiers.length > 0
      ? Math.min(...quantityPrice.tiers.map((t) => Number(t.min_qty)))
      : null
  const qtyBelowLowestTier =
    quantityPricingEnabled &&
    lowestTierMinQty != null &&
    Number.isFinite(lowestTierMinQty) &&
    quantity < lowestTierMinQty

  return (
    <div className="container mx-auto px-4 py-8">
      <Button variant="ghost" onClick={() => router.back()} className="mb-6 -ml-4">
        <ArrowLeft className="h-4 w-4 mr-2" />
        Back
      </Button>

      <div className="grid md:grid-cols-2 gap-8 lg:gap-12">
        {/* Product Image */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="space-y-4"
        >
          <Card className="overflow-hidden rounded-2xl border-2 border-primary/10">
            <div className="relative aspect-square bg-muted/30">
              <Image
                src={getDisplayImageUrl(getFirstImageUrl(product.image), getApiBaseUrl()) || "/placeholder.svg"}
                alt={toPlainText(product.item_name) || "Product image"}
                fill
                className="object-contain p-8"
                priority
              />
            </div>
          </Card>
        </motion.div>

        {/* Product Details */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="space-y-6"
        >
          <div>
            <div className="flex items-center gap-2 mb-2">
              {product.item_group && (
                <Link
                  href={`/products?category=${encodeURIComponent(product.item_group)}`}
                  className="inline-flex"
                  aria-label={`View more products in ${product.item_group}`}
                >
                  <Badge
                    variant="outline"
                    className="text-xs cursor-pointer hover:bg-primary/10 hover:text-primary transition-colors"
                  >
                    {product.item_group}
                  </Badge>
                </Link>
              )}
              {product.brand && (
                <Badge variant="outline" className="text-xs">
                  {product.brand}
                </Badge>
              )}
            </div>
            <h1 className="text-4xl font-black mb-3 tracking-tight">
              {toPlainText(product.item_name)}
            </h1>
            {parseTags(product.tags).length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3" aria-label="Product tags">
                {parseTags(product.tags).map((tagLabel) => (
                  <TagBadge key={tagLabel} tag={tagLabel} variant="chip" />
                ))}
              </div>
            )}
            {product.description && (
              <p className="text-muted-foreground leading-relaxed">
                {toPlainText(product.description)}
              </p>
            )}
          </div>

          {/* Price — quantity_pricing preview when enabled */}
          <Card className="p-6 bg-primary/5 rounded-2xl border-primary/20">
            {(() => {
              if (quantityPricingEnabled && quantityPrice && sellPrice > 0) {
                return (
                  <div className="space-y-2">
                    <div className="flex items-baseline gap-3 flex-wrap">
                      {showStrikethrough ? (
                        <>
                          <span className="text-xl text-muted-foreground line-through">
                            {formatPrice(baseRate, user?.defaultCurrency)}
                          </span>
                          <span className="text-4xl font-black text-primary">
                            {formatPrice(sellPrice, user?.defaultCurrency)}
                          </span>
                        </>
                      ) : (
                        <span className="text-4xl font-black text-primary">
                          {formatPrice(sellPrice, user?.defaultCurrency)}
                        </span>
                      )}
                      {perUnit ? <span className="text-muted-foreground">per {perUnit}</span> : null}
                    </div>
                    {cartItem && Number(cartItem.rate) > 0 && Number(cartItem.rate) !== sellPrice && (
                      <p className="text-xs text-muted-foreground">
                        Cart charged rate: {formatPrice(Number(cartItem.rate), user?.defaultCurrency)}{" "}
                        (final)
                      </p>
                    )}
                    {qtyBelowLowestTier && (
                      <p className="text-xs text-muted-foreground">
                        Showing base rate — qty is below the lowest pricing tier.
                      </p>
                    )}
                    {stockForSelectedUom != null && (
                      <p className="text-sm text-muted-foreground">
                        Stock: {stockForSelectedUom} {perUnit}
                      </p>
                    )}
                  </div>
                )
              }

              if (quantityPricingEnabled && !quantityPrice) {
                return (
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      No quantity pricing for {perUnit || "this UOM"}.{" "}
                      {sellPrice > 0
                        ? `Showing ${formatPrice(sellPrice, user?.defaultCurrency)}.`
                        : "Price unavailable for this unit."}
                    </p>
                    {stockForSelectedUom != null && (
                      <p className="text-sm text-muted-foreground">
                        Stock: {stockForSelectedUom} {perUnit}
                      </p>
                    )}
                  </div>
                )
              }

              const display = getPriceDisplay({
                basePrice: Number(sellPrice ?? 0),
                currency: user?.defaultCurrency,
                marginInfo: product.customer_price_margin,
              })

              if (display.kind === "hidden") {
                return (
                  <div>
                    <p className="text-sm text-muted-foreground">
                      Pricing available on request. Please contact us for a quote.
                    </p>
                  </div>
                )
              }

              if (display.kind === "range") {
                return (
                  <div className="flex items-baseline gap-3">
                    <span className="text-3xl sm:text-4xl font-black text-primary">
                      {display.minLabel} - {display.maxLabel}
                    </span>
                    {perUnit ? <span className="text-muted-foreground">per {perUnit}</span> : null}
                  </div>
                )
              }

              return (
                <div className="space-y-2">
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl font-black text-primary">{display.label}</span>
                    {perUnit ? <span className="text-muted-foreground">per {perUnit}</span> : null}
                  </div>
                  {stockForSelectedUom != null && (
                    <p className="text-sm text-muted-foreground">
                      Stock: {stockForSelectedUom} {perUnit}
                    </p>
                  )}
                </div>
              )
            })()}
          </Card>

          {/* UOM Selector — list/stock from uoms[]; price from quantity_pricing when enabled */}
          {product.uoms && product.uoms.length > 1 && (
            <div className="space-y-3">
              <Label className="text-base font-bold">Select Unit of Measurement</Label>
              <RadioGroup
                value={effectiveUom || undefined}
                onValueChange={handleUomChange}
                className="space-y-2"
              >
                {product.uoms.map((uom: any) => {
                  const qpRow = getQuantityPricingRow(quantityPricing, uom.uom)
                  const uomSellPrice = quantityPricingEnabled && qpRow
                    ? getTierRate(qpRow.tiers, quantity, Number(qpRow.base_rate) || 0)
                    : Number(uom.price_list_rate ?? 0)
                  const uomBaseRate =
                    quantityPricingEnabled && qpRow
                      ? Number(qpRow.base_rate) || 0
                      : Number(uom.price_list_rate ?? 0)
                  const uomStrike =
                    quantityPricingEnabled &&
                    !!qpRow &&
                    uomSellPrice < uomBaseRate &&
                    uomBaseRate > 0
                  const stockQty = Number(uom.actual_qty_based_on_uom)

                  return (
                    <motion.div
                      key={uom.uom}
                      whileHover={{ scale: 1.02 }}
                      className="flex items-center space-x-3 p-4 border-2 rounded-xl hover:border-primary/50 hover:bg-primary/5 transition-all cursor-pointer"
                    >
                      <RadioGroupItem value={uom.uom} id={uom.uom} />
                      <Label
                        htmlFor={uom.uom}
                        className="flex-1 cursor-pointer flex justify-between items-center gap-3"
                      >
                        <div>
                          <span className="font-bold">{uom.uom}</span>
                          {uom.conversion_factor !== 1 && (
                            <span className="text-xs text-muted-foreground ml-2">
                              (Conversion: {uom.conversion_factor}x)
                            </span>
                          )}
                          {Number.isFinite(stockQty) && (
                            <p className="text-xs text-muted-foreground mt-1">
                              Stock: {stockQty}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          {uomStrike ? (
                            <div className="flex items-baseline justify-end gap-2">
                              <span className="text-sm text-muted-foreground line-through">
                                {formatPrice(uomBaseRate, user?.defaultCurrency)}
                              </span>
                              <span className="font-bold text-lg">
                                {formatPrice(uomSellPrice, user?.defaultCurrency)}
                              </span>
                            </div>
                          ) : (
                            (() => {
                              const display = getPriceDisplay({
                                basePrice: uomSellPrice,
                                currency: user?.defaultCurrency,
                                marginInfo: product.customer_price_margin,
                              })
                              const label =
                                display.kind === "hidden"
                                  ? "Price on Request"
                                  : display.kind === "range"
                                    ? `${display.minLabel} - ${display.maxLabel}`
                                    : display.label
                              return <div className="font-bold text-lg">{label}</div>
                            })()
                          )}
                        </div>
                      </Label>
                    </motion.div>
                  )
                })}
              </RadioGroup>
            </div>
          )}

          {/* Quantity Selector */}
          <div className="space-y-3">
            <Label className="text-base font-bold">Quantity</Label>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-0 border-2 rounded-xl overflow-hidden bg-background">
                <Button
                  onClick={handleDecrement}
                  variant="ghost"
                  size="icon"
                  className="h-12 w-12 rounded-none cursor-pointer"
                  disabled={(!cartItem && quantity <= 1) || isSyncing}
                  aria-label="Decrease quantity"
                >
                  <Minus className="h-5 w-5" />
                </Button>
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
                  className="w-20 text-center text-lg font-bold bg-transparent border-none focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  min="1"
                  disabled={isSyncing}
                  aria-label="Quantity"
                />
                <Button
                  onClick={handleIncrement}
                  variant="ghost"
                  size="icon"
                  className="h-12 w-12 rounded-none cursor-pointer"
                  disabled={isSyncing}
                  aria-label="Increase quantity"
                >
                  <Plus className="h-5 w-5" />
                </Button>
              </div>
              <div className="text-lg">
                {cartItem ? (
                  <>
                    Line total:{" "}
                    <span className="font-black text-primary text-xl">
                      {formatPrice(chargedTotal, user?.defaultCurrency)}
                    </span>
                    {previewTotal !== chargedTotal && (
                      <span className="block text-xs text-muted-foreground mt-1">
                        Preview at qty {quantity}: {formatPrice(previewTotal, user?.defaultCurrency)}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Total:{" "}
                    <span className="font-black text-primary text-xl">
                      {formatPrice(previewTotal, user?.defaultCurrency)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Tier table from quantity_pricing */}
          {quantityPricingEnabled &&
            Array.isArray(quantityPricing?.uoms) &&
            quantityPricing.uoms.length > 0 && (
              <Card className="p-5 bg-muted/30 rounded-xl">
                <h3 className="font-bold mb-3">Quantity pricing</h3>
                <div className="space-y-3 text-sm">
                  {quantityPricing.uoms.map((row) => {
                    const tiers = sortTiersAscending(row.tiers)
                    if (tiers.length === 0) return null
                    return (
                      <div key={row.uom}>
                        <p className="font-semibold mb-1">{row.uom}</p>
                        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                          {tiers.map((tier, idx) => (
                            <li key={`${row.uom}-${tier.min_qty}-${idx}`}>
                              {formatTierRangeLabel(tiers, idx)}:{" "}
                              <span className="font-medium text-foreground">
                                {formatPrice(Number(tier.rate) || 0, user?.defaultCurrency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )
                  })}
                </div>
              </Card>
            )}

          {/* Add Note */}
          <div className="space-y-3">
            <Label htmlFor="note" className="text-base font-bold">
              Add Note (Optional)
            </Label>
            <Textarea
              id="note"
              placeholder="Special instructions, delivery preferences, etc."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-[100px] rounded-xl"
            />
          </div>

          {/* Add to Cart Button */}
          <Button
            size="lg"
            className="w-full text-lg h-14 rounded-xl font-bold cursor-pointer"
            onClick={handleAddToCart}
            disabled={isSyncing || (!cartItem && sellPrice <= 0) || !resolvedWarehouse}
            variant={cartItem ? "outline" : "default"}
          >
            {isSyncing ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                {cartItem ? "Updating..." : "Adding..."}
              </span>
            ) : cartItem ? (
              `In Cart - ${formatPrice(chargedTotal, user?.defaultCurrency)}`
            ) : sellPrice <= 0 ? (
              "Price unavailable"
            ) : !resolvedWarehouse ? (
              "Warehouse required"
            ) : (
              `Add to Cart - ${formatPrice(previewTotal, user?.defaultCurrency)}`
            )}
          </Button>

          {/* Product Info */}
          <Card className="p-6 bg-muted/30 rounded-xl">
            <div className="space-y-3 text-sm">
              {product.item_group && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Category:</span>
                  <span className="font-bold">{product.item_group}</span>
                </div>
              )}
              {product.brand && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Brand:</span>
                  <span className="font-bold">{product.brand}</span>
                </div>
              )}
              {product.item_tax_template && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax template:</span>
                  <span className="font-bold">{product.item_tax_template}</span>
                </div>
              )}
            </div>
          </Card>

          {/* Pricing Rules */}
          {product.pricing_rule_details && product.pricing_rule_details.length > 0 && (
            <Card className="p-6 bg-primary/5 border-primary/20 rounded-xl">
              <h3 className="font-bold mb-3">Special Offers</h3>
              <div className="space-y-2">
                {product.pricing_rule_details.map((rule: any, idx: number) => (
                  <div key={idx} className="p-3 bg-background rounded-lg">
                    {rule.custom_offer_text && (
                      <p className="font-semibold text-primary">{rule.custom_offer_text}</p>
                    )}
                    {rule.custom_pricing_rule_description && (
                      <p className="text-sm text-muted-foreground mt-1">
                        {rule.custom_pricing_rule_description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </motion.div>
      </div>
    </div>
  )
}
