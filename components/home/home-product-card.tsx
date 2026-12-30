"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { Flame, Sparkles } from "lucide-react"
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
import type { CatalogProduct } from "@/features/products/all-products-types"

type HomeProductCardProps = {
  product: CatalogProduct
  rank?: number
  flag?: string
  flagColor?: string
  note?: string
  noteMark?: "spark"
  pack?: string
  claimPercent?: number
}

export const HomeProductCard = ({
  product,
  rank,
  flag,
  flagColor,
  note,
  noteMark,
  pack,
  claimPercent,
}: HomeProductCardProps) => {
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
  const hasDiscount = priceOk && product.mrp != null && product.mrp > product.price
  const offPercent = hasDiscount
    ? product.discountPercent && product.discountPercent > 0
      ? product.discountPercent
      : Math.max(1, Math.round((1 - product.price / product.mrp!) * 100))
    : priceOk && product.discountPercent && product.discountPercent > 0
      ? product.discountPercent
      : 0
  const href = `/products/${encodeURIComponent(product.id)}`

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
    } catch (error) {
      console.error("Failed to add item:", error)
      toast.error(error instanceof Error ? error.message : "Could not add item to cart.")
    }
  }, [
    user,
    priceOk,
    addButtonRef,
    playAddToCartAnimation,
    addItem,
    product.id,
    product.rate,
    product.unit,
    resolvedWarehouse,
  ])

  const handleInc = useCallback(async () => {
    if (!user || !cartItem) return
    setIsMutating(true)
    try {
      await updateItem(cartItem.name, { qty: quantity + 1 })
    } catch (error) {
      console.error("Failed to update item:", error)
      toast.error(error instanceof Error ? error.message : "Could not update cart.")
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
    } catch (error) {
      console.error("Failed to update item:", error)
      toast.error(error instanceof Error ? error.message : "Could not update cart.")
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

  return (
    <article className="hm-product">
      <Link href={href} className="hm-photo" aria-label={product.name}>
        <img
          src={imgSrc}
          alt={imgSrc === PLACEHOLDER_IMAGE || imgSrc === NO_IMAGE_SRC ? "No image available" : ""}
          loading="lazy"
          decoding="async"
          onError={handleImgError}
        />
        <span className="hm-tag hm-tag-top">
          {rank ? <span className="hm-rank">#{rank}</span> : null}
          <b>{product.name}</b>
        </span>
        <span className="hm-tag hm-tag-bottom">
          {priceOk ? (
            <>
              <b>{formatPrice(product.price, user?.defaultCurrency)}</b> / {product.unit}
              {hasDiscount ? <s>{formatPrice(product.mrp!, user?.defaultCurrency)}</s> : null}
            </>
          ) : (
            <b>Price unavailable</b>
          )}
        </span>
        {flag ? (
          <span className="hm-flag" style={{ background: flagColor || "#0b6b1d" }}>
            {flag}
          </span>
        ) : offPercent > 0 ? (
          <span className="hm-flag" style={{ background: "#dc2626" }}>
            −{offPercent}%
          </span>
        ) : null}
      </Link>
      <div className="hm-info">
        {pack ? <span>{pack}</span> : null}
        {claimPercent != null ? (
          <div className="hm-claim">
            <div className="hm-claim-row">
              <span>
                <Flame size={12} strokeWidth={2.2} aria-hidden="true" />
                Selling fast
              </span>
              <span>{claimPercent}% claimed</span>
            </div>
            <span className="hm-claim-meter" aria-hidden="true">
              <span style={{ width: `${claimPercent}%` }} />
            </span>
          </div>
        ) : null}
        {note ? (
          <span className="hm-note">
            {noteMark === "spark" ? <Sparkles size={12} strokeWidth={1.8} aria-hidden="true" /> : null}
            {note}
          </span>
        ) : null}
        {quantity > 0 ? (
          <div className="hm-stepper">
            <button
              type="button"
              aria-label={`Remove one ${product.name}`}
              onClick={handleDec}
              disabled={isMutating}
            >
              −
            </button>
            <span>{quantity} in cart</span>
            <button
              type="button"
              aria-label={`Add one ${product.name}`}
              onClick={handleInc}
              disabled={isMutating}
            >
              +
            </button>
          </div>
        ) : (
          <button
            ref={addButtonRef}
            type="button"
            className="hm-add"
            onClick={handleAdd}
            disabled={!priceOk || isMutating || !user}
            aria-label={`Add ${product.name} to cart`}
          >
            + Add
          </button>
        )}
      </div>
    </article>
  )
}
