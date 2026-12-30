"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { useAddToCartAnimation } from "@/hooks/use-add-to-cart-animation"
import { getApiBaseUrl } from "@/lib/api/client"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { findCartLineByItemCode } from "@/lib/cart/utils"
import { formatPrice } from "@/lib/utils/currency"
import { getDisplayImageUrl, getThumbnailImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import { PLACEHOLDER_IMAGE } from "@/features/products/all-products-adapter"
import type { CatalogProduct, CatalogScheme } from "@/features/products/all-products-types"
import { WishlistButton } from "@/components/wishlist/wishlist-button"
import {
  IconFlame,
  IconGift,
  IconMinus,
  IconPlus,
  IconTrend,
} from "./icons"

type AllProductCardProps = {
  product: CatalogProduct
  onNavigate?: () => void
}

/**
 * Match B2B-All-Products-final.html badgesFor():
 * - scheme flag / multi-scheme schb
 * - non-scheme image tags as extra flags
 * - top seller pill on the card
 * - offered-item strip on the image
 */
const buildRibbons = (
  product: CatalogProduct
): Array<
  | { kind: "scheme"; scheme: CatalogScheme; label: string; title: string }
  | { kind: "tag"; label: string; title: string }
> => {
  const schemes = (product.schemes || []).filter((s) => s.buy > 0 && s.free > 0)
  const ribbons: Array<
    | { kind: "scheme"; scheme: CatalogScheme; label: string; title: string }
    | { kind: "tag"; label: string; title: string }
  > = schemes.map((scheme) => ({
    kind: "scheme" as const,
    scheme,
    label: `${scheme.buy}+${scheme.free}`,
    title: `Buy ${scheme.buy} get ${scheme.free} free`,
  }))

  for (const tag of product.imageTags || []) {
    const label = tag.trim()
    if (!label) continue
    ribbons.push({ kind: "tag", label, title: label })
  }

  // Fallback: if API flagged a scheme but gave no N+M pairs, show a scheme ribbon
  if (ribbons.length === 0 && product.hasScheme) {
    ribbons.push({
      kind: "tag",
      label: "Scheme",
      title: "Item has a scheme",
    })
  }

  return ribbons
}

export const AllProductCard = ({ product, onNavigate }: AllProductCardProps) => {
  const { cart, addItem, updateItem, removeItem } = useCartContext()
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const [isMutating, setIsMutating] = useState(false)
  const { addButtonRef, playAddToCartAnimation } = useAddToCartAnimation()
  const listImageSrc =
    getThumbnailImageUrl(product.imageUrl, getApiBaseUrl()) || PLACEHOLDER_IMAGE || NO_IMAGE_SRC
  const [imgSrc, setImgSrc] = useState(listImageSrc)

  useEffect(() => {
    setImgSrc(listImageSrc)
  }, [listImageSrc])

  const cartItem = findCartLineByItemCode(cart?.items, product.id)
  const quantity = cartItem?.qty || 0
  const priceOk = product.price > 0
  /** Selling below standard selling → strike + % OFF (approved UI) */
  const hasDiscount =
    priceOk && product.mrp != null && product.mrp > product.price
  const offPercent = hasDiscount
    ? product.discountPercent && product.discountPercent > 0
      ? product.discountPercent
      : Math.max(1, Math.round((1 - product.price / product.mrp!) * 100))
    : 0
  const ribbons = buildRibbons(product)
  const multiRibbon = ribbons.length > 1
  const firstRibbon = ribbons[0]
  const schemeRibbons = ribbons.filter((r) => r.kind === "scheme")
  // Offered strip only when the item has a promotional scheme (N+M / free goods)
  const hasSchemeOffer =
    (product.schemes?.length ?? 0) > 0 || Boolean(product.hasScheme)
  const showOfferedStrip = hasSchemeOffer
  const offeredTitle = product.offeredItemName
    ? `Offered item: ${product.offeredItemName}`
    : product.schemes[0]
      ? `Buy ${product.schemes[0].buy} get ${product.schemes[0].free} free`
      : "Offered item"
  const soldQty =
    product.soldLastMonth != null && Number.isFinite(product.soldLastMonth)
      ? product.soldLastMonth
      : null

  const handleAdd = useCallback(async () => {
    if (!user || !priceOk) return
    const origin = addButtonRef.current?.getBoundingClientRect() ?? null
    playAddToCartAnimation(origin)
    try {
      await addItem({
        item_code: product.id,
        qty: 1,
        rate: product.rate,
        warehouse: resolvedWarehouse,
        uom: product.unit,
      })
    } catch (e) {
      console.error("Failed to add item:", e)
      toast.error(e instanceof Error ? e.message : "Could not add item to cart.")
    }
  }, [
    user,
    priceOk,
    addItem,
    product.id,
    product.rate,
    product.unit,
    resolvedWarehouse,
    addButtonRef,
    playAddToCartAnimation,
  ])

  const handleInc = useCallback(async () => {
    if (!user || !cartItem) return
    setIsMutating(true)
    try {
      await updateItem(cartItem.name, { qty: quantity + 1 })
    } catch (e) {
      console.error("Failed to update item:", e)
      toast.error(e instanceof Error ? e.message : "Could not update cart.")
    } finally {
      setIsMutating(false)
    }
  }, [user, cartItem, updateItem, quantity])

  const handleDec = useCallback(async () => {
    if (!cartItem) return
    setIsMutating(true)
    try {
      if (quantity <= 1) await removeItem(cartItem.name)
      else await updateItem(cartItem.name, { qty: quantity - 1 })
    } catch (e) {
      console.error("Failed to update item:", e)
      toast.error(e instanceof Error ? e.message : "Could not update cart.")
    } finally {
      setIsMutating(false)
    }
  }, [cartItem, quantity, removeItem, updateItem])

  const handleImgError = () => {
    const original = getDisplayImageUrl(product.imageUrl, getApiBaseUrl())
    if (original && imgSrc !== original) {
      setImgSrc(original)
      return
    }
    setImgSrc(PLACEHOLDER_IMAGE)
  }

  // Single flag markup (inside .ap-img or wrapped by .ap-schb)
  const flagEl = firstRibbon ? (
    <div className="ap-flag" title={firstRibbon.title}>
      <span>{firstRibbon.label}</span>
    </div>
  ) : null

  // Multi: schb sits on the card (HTML: card>.schb); single: flag sits on the image
  const schemeBlock = multiRibbon ? (
    <div
      className="ap-schb"
      tabIndex={0}
      aria-label={`${ribbons.length} offers`}
    >
      {flagEl}
      <span className="ap-smore">+{ribbons.length - 1}</span>
      <div className="ap-spop" role="tooltip">
        <b>{schemeRibbons.length > 0 ? "Schemes" : "Tags"}</b>
        {ribbons.map((r) => (
          <div key={`${r.kind}-${r.label}`}>
            <span>{r.label}</span>
            {r.kind === "scheme"
              ? `Buy ${r.scheme.buy}, get ${r.scheme.free} free`
              : r.title}
          </div>
        ))}
      </div>
    </div>
  ) : firstRibbon ? (
    flagEl
  ) : null

  return (
    <article className="ap-card">
      {product.isTopSeller ? (
        <div
          className="ap-cardtop"
          title={`Top seller in ${product.category || "category"}`}
        >
          <IconFlame />
          <span>Top seller</span>
        </div>
      ) : null}

      {multiRibbon ? schemeBlock : null}

      <WishlistButton
        itemCode={product.id}
        itemName={product.name}
        className="top-[calc(var(--cp)+6px)] right-[calc(var(--cp)+6px)]"
      />

      <Link
        href={`/products/${encodeURIComponent(product.id)}`}
        className="ap-img"
        onClick={onNavigate}
        aria-label={product.name}
      >
        {!multiRibbon ? schemeBlock : null}
        {showOfferedStrip ? (
          <div className="ap-ostrip" title={offeredTitle}>
            <IconGift />
            <span>Offered item</span>
          </div>
        ) : null}
        <img
          src={imgSrc}
          alt={imgSrc === PLACEHOLDER_IMAGE || imgSrc === NO_IMAGE_SRC ? "No image available" : ""}
          loading="lazy"
          decoding="async"
          onError={handleImgError}
        />
      </Link>

      <div className="ap-info">
        <Link
          href={`/products/${encodeURIComponent(product.id)}`}
          className="ap-name"
          title={product.name}
          onClick={onNavigate}
        >
          {product.name}
        </Link>
        {soldQty != null && soldQty > 0 && product.soldCaption ? (
          <div className="ap-sold">
            <IconTrend />
            {soldQty.toLocaleString("en-AU")} {product.soldCaption}
          </div>
        ) : null}
      </div>

      <div className="ap-price">
        {priceOk ? (
          <>
            <b>{formatPrice(product.price, user?.defaultCurrency)}</b>
            {hasDiscount ? (
              <s>{formatPrice(product.mrp!, user?.defaultCurrency)}</s>
            ) : null}
            <div className="row2">
              <span className="per">per {product.unit}</span>
              {hasDiscount && offPercent > 0 ? (
                <span className="off">{offPercent}% OFF</span>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <span className="unavail">Price unavailable</span>
            <div className="row2">
              <span className="per">per {product.unit}</span>
            </div>
          </>
        )}
      </div>

      {quantity > 0 ? (
        <div className="ap-step">
          <button
            type="button"
            aria-label="Decrease quantity"
            onClick={handleDec}
            disabled={isMutating}
          >
            <IconMinus />
          </button>
          <b>{quantity}</b>
          <button
            type="button"
            aria-label="Increase quantity"
            onClick={handleInc}
            disabled={isMutating}
          >
            <IconPlus />
          </button>
        </div>
      ) : (
        <button
          ref={addButtonRef}
          type="button"
          className="ap-add"
          onClick={handleAdd}
          disabled={!priceOk || isMutating || !user}
          aria-label={`Add ${product.name} to cart`}
        >
          Add
        </button>
      )}
    </article>
  )
}

export const AllProductSkeleton = () => (
  <div className="ap-sk" aria-hidden>
    <i style={{ aspectRatio: "4/3" }} />
    <i style={{ height: 14, width: "85%" }} />
    <i style={{ height: 14, width: "55%" }} />
    <i style={{ height: 38, marginTop: "auto" }} />
  </div>
)
