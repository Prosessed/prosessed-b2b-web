"use client"

import { ChevronLeft, ChevronRight, ShoppingCart, Trash2 } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { getApiBaseUrl } from "@/lib/api/client"
import { resolveSavedItemPricing, type SavedListItem } from "@/lib/api/wishlist"
import { normalizeItemCode } from "@/lib/cart/utils"
import { formatPrice } from "@/lib/utils/currency"
import { toPlainText } from "@/lib/utils/html"
import { getFirstImageUrl, getThumbnailImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"

type SavedForLaterSectionProps = {
  items: SavedListItem[]
  total: number
  currency: string
  busyCode: string | null
  moveDisabled: boolean
  isInCart: (itemCode: string) => boolean
  onMoveToCart: (item: SavedListItem) => void
  onRemove: (item: SavedListItem) => void
}

type SliderState = {
  overflow: boolean
  atStart: boolean
  atEnd: boolean
}

const INITIAL_SLIDER: SliderState = { overflow: false, atStart: true, atEnd: true }

export const SavedForLaterSection = ({
  items,
  total,
  currency,
  busyCode,
  moveDisabled,
  isInCart,
  onMoveToCart,
  onRemove,
}: SavedForLaterSectionProps) => {
  const railRef = useRef<HTMLUListElement | null>(null)
  const [slider, setSlider] = useState<SliderState>(INITIAL_SLIDER)
  const hasItems = items.length > 0

  const measure = useCallback(() => {
    const rail = railRef.current
    if (!rail) {
      setSlider(INITIAL_SLIDER)
      return
    }
    const maxScroll = rail.scrollWidth - rail.clientWidth
    const next: SliderState = {
      overflow: maxScroll > 1,
      atStart: rail.scrollLeft <= 1,
      atEnd: rail.scrollLeft >= maxScroll - 1,
    }
    setSlider((prev) =>
      prev.overflow === next.overflow && prev.atStart === next.atStart && prev.atEnd === next.atEnd
        ? prev
        : next
    )
  }, [])

  useEffect(() => {
    measure()
    const rail = railRef.current
    if (!rail) return
    const observer = new ResizeObserver(measure)
    observer.observe(rail)
    return () => observer.disconnect()
  }, [measure, items.length])

  const slide = (direction: 1 | -1) => {
    const rail = railRef.current
    if (!rail) return
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    rail.scrollBy({
      left: direction * rail.clientWidth * 0.85,
      behavior: reduceMotion ? "auto" : "smooth",
    })
  }

  const handlePrevious = () => slide(-1)
  const handleNext = () => slide(1)

  return (
    <section className="saved" aria-label="Saved for later">
      <div className="flex min-h-[34px] items-center justify-between gap-3">
        <h2>
          Saved for later <span>{total}</span>
        </h2>
        {slider.overflow ? (
          <div className="sug-nav">
            <button
              type="button"
              className="sug-btn"
              aria-label="Previous saved items"
              disabled={slider.atStart}
              onClick={handlePrevious}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="sug-btn"
              aria-label="Next saved items"
              disabled={slider.atEnd}
              onClick={handleNext}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {hasItems ? (
        <ul className="sv-grid" ref={railRef} onScroll={measure} aria-label="Saved items">
          {items.map((row) => {
            const name = toPlainText(row.item_name) || row.item_code
            const { rate } = resolveSavedItemPricing(row)
            const busy = busyCode === normalizeItemCode(row.item_code)
            const inCart = isInCart(row.item_code)
            const href = `/products/${encodeURIComponent(row.item_code)}`
            const image =
              getThumbnailImageUrl(getFirstImageUrl(row.image), getApiBaseUrl()) || NO_IMAGE_SRC

            return (
              <li className="sv" key={row.item_code}>
                <Link className="th" href={href} tabIndex={-1} aria-hidden>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image} alt="" loading="lazy" />
                </Link>
                <button
                  type="button"
                  className="sv-remove"
                  disabled={Boolean(busyCode)}
                  aria-label={`Remove ${name} from saved items`}
                  title="Remove"
                  onClick={() => onRemove(row)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <Link className="nm hover:underline" href={href} title={name}>
                  {name}
                </Link>
                <div className="pr">
                  {rate > 0 ? (
                    formatPrice(rate, currency)
                  ) : (
                    <small className="text-xs font-normal text-[var(--cp-muted)]">
                      Price unavailable
                    </small>
                  )}
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={Boolean(busyCode) || moveDisabled || (!inCart && rate <= 0)}
                  aria-busy={busy}
                  aria-label={`Move ${name} to cart`}
                  onClick={() => onMoveToCart(row)}
                >
                  <ShoppingCart className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {busy ? "Updating…" : "Move to cart"}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-[var(--cp-muted)]">
          No saved items yet. Use Save for later on a cart item to keep it here.
        </p>
      )}
    </section>
  )
}
