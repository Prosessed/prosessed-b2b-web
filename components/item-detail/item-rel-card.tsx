"use client"

/**
 * PDP-specific carousel card (Design 1 `relCard`).
 *
 * NOTE: `components/product-card.tsx` is intentionally NOT modified.
 */

import Image from "next/image"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { getApiBaseUrl } from "@/lib/api/client"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { findCartLineByItemCode } from "@/lib/cart/utils"
import { toPlainText } from "@/lib/utils/html"
import { getThumbnailImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import { getPriceDisplay, type PriceDisplay } from "@/lib/utils/pricing"
import { WishlistButton } from "@/components/wishlist/wishlist-button"
export type ItemRelCardProps = {
  id: string
  name: string
  /** Display price (price_list_rate ?? rate). */
  price: number
  /** Cart rate; falls back to `price` when missing. */
  rate?: number
  image: string
  /** UOM for the "per {unit}" label. */
  unit?: string
  /**
   * Purchase-history detail. `undefined` = no chip, `""` = plain "Bought before",
   * any other string renders "Bought before · {label}".
   */
  boughtBeforeLabel?: string
  badge?: string
  /** Hides the add / stepper control (e.g. read-only contexts). */
  excludeAdd?: boolean
  priceUnavailable?: boolean
}

const getPriceLabel = (display: PriceDisplay): string => {
  if (display.kind === "hidden") return "Price on request"
  if (display.kind === "range") return `${display.minLabel} - ${display.maxLabel}`
  return display.label
}

export const ItemRelCard = ({
  id,
  name,
  price,
  rate,
  image,
  unit,
  boughtBeforeLabel,
  badge,
  excludeAdd = false,
  priceUnavailable = false,
}: ItemRelCardProps) => {
  const { user } = useAuth()
  const { cart, addItem, updateItem, removeItem } = useCartContext()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const [isMutating, setIsMutating] = useState(false)

  const displayName = toPlainText(name)
  const displayUnit = unit || "Unit"
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const cartRate = rate && rate > 0 ? rate : price > 0 ? price : 0
  const unavailable = priceUnavailable || cartRate <= 0
  const priceLabel = unavailable
    ? null
    : getPriceLabel(
        getPriceDisplay({ basePrice: Number(price ?? 0), currency: user?.defaultCurrency })
      )

  const cartLine = findCartLineByItemCode(cart?.items, id)
  const quantity = cartLine?.qty ?? 0
  const hasBoughtBeforeChip = boughtBeforeLabel !== undefined

  const imageSrc = getThumbnailImageUrl(image, getApiBaseUrl()) || NO_IMAGE_SRC

  const runMutation = async (mutation: () => Promise<void>, errorMessage: string) => {
    setIsMutating(true)
    try {
      await mutation()
    } catch (error) {
      console.error(errorMessage, error)
      toast.error(error instanceof Error ? error.message : errorMessage)
    } finally {
      setIsMutating(false)
    }
  }

  const handleAdd = async () => {
    if (!user || unavailable) return
    await runMutation(async () => {
      await addItem({
        item_code: id,
        qty: 1,
        rate: cartRate,
        warehouse: resolvedWarehouse,
        uom: displayUnit,
      })
      toast.success(`${displayName} added to cart`)
    }, "Could not add item to cart")
  }

  const handleIncrement = async () => {
    if (!user || !cartLine || unavailable) return
    await runMutation(
      () => updateItem(cartLine.name, { qty: quantity + 1 }),
      "Could not update cart"
    )
  }

  const handleDecrement = async () => {
    if (!cartLine) return
    await runMutation(
      () =>
        quantity <= 1
          ? removeItem(cartLine.name)
          : updateItem(cartLine.name, { qty: quantity - 1 }),
      "Could not update cart"
    )
  }

  return (
    <article className="rcard">
      <div className="rimg">
        {badge ? <span className="rbadge">{badge}</span> : null}
        {!excludeAdd ? <WishlistButton itemCode={id} itemName={displayName} /> : null}
        <Link href={`/products/${id}`} tabIndex={-1} aria-hidden="true" className="block h-full w-full">
          <Image
            src={imageSrc}
            alt=""
            width={400}
            height={400}
            sizes="(max-width: 600px) 45vw, (max-width: 900px) 30vw, 20vw"
            className="h-full w-full object-contain"
          />
        </Link>
      </div>

      <div className="rbody">
        <Link
          href={`/products/${id}`}
          title={displayName}
          className="focus-brand rounded hover:text-[var(--brand)]"
        >
          <h3 className="rname">{displayName}</h3>
        </Link>

        <div className="rprice">
          {unavailable ? (
            <span className="text-[13px] text-[color:var(--marketplace-muted)]">Price unavailable</span>
          ) : (
            <>
              <b>{priceLabel}</b>
              <span>per {displayUnit}</span>
            </>
          )}
        </div>

        {hasBoughtBeforeChip ? (
          <span className="rlast">
            {boughtBeforeLabel ? `Bought before · ${boughtBeforeLabel}` : "Bought before"}
          </span>
        ) : null}

        {!excludeAdd ? (
          <div className="radd">
            {quantity === 0 ? (
              <button
                type="button"
                onClick={handleAdd}
                disabled={isMutating || !user || unavailable}
                aria-label={
                  unavailable ? `Price unavailable for ${displayName}` : `Add ${displayName} to cart`
                }
                className="addbtn focus-brand"
              >
                {isMutating ? (
                  <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  "Add"
                )}
              </button>
            ) : (
              <div
                role="group"
                aria-label={`Quantity of ${displayName} in cart`}
                className="mini"
              >
                <button
                  type="button"
                  onClick={handleDecrement}
                  disabled={isMutating}
                  aria-label={`Decrease quantity of ${displayName}`}
                  className="focus-brand"
                >
                  −
                </button>
                <span aria-live="polite" className="text-sm font-bold tabular-nums px-1">
                  {isMutating ? (
                    <Loader2 className="mx-auto h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    quantity
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleIncrement}
                  disabled={isMutating || unavailable}
                  aria-label={`Increase quantity of ${displayName}`}
                  className="focus-brand"
                >
                  +
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </article>
  )
}