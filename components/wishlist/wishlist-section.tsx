"use client"

import { ArrowRight, ChevronLeft, ChevronRight, Heart } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react"
import { toast } from "sonner"
import { getApiBaseUrl } from "@/lib/api/client"
import { useItemImageMap, useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { getSavedListErrorMessage, resolveSavedItemPricing, type SavedListItem } from "@/lib/api/wishlist"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { findCartLineByItemCode } from "@/lib/cart/utils"
import { formatPrice } from "@/lib/utils/currency"
import { formatOrderDateShort } from "@/features/orders/my-orders-status"
import { toPlainText } from "@/lib/utils/html"
import { collectProductImageUrls, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import { useAddToCartAnimation } from "@/hooks/use-add-to-cart-animation"
import { useSavedList } from "@/lib/wishlist/context"

const SCROLL_EDGE_TOLERANCE_PX = 2

const itemImageSources = (
  item: SavedListItem,
  fallback?: string | string[] | null
): string[] => {
  const row = item as SavedListItem & {
    item_image?: string | string[] | null
    website_image?: string | string[] | null
    thumbnail?: string | string[] | null
    image_url?: string | string[] | null
  }
  return collectProductImageUrls(
    [row.image, row.item_image, row.website_image, row.thumbnail, row.image_url, fallback],
    getApiBaseUrl()
  )
}

const itemPack = (item: SavedListItem): string => {
  const row = item as SavedListItem & {
    pack_size?: string | null
    custom_pack_size?: string | null
    custom_pack?: string | null
    packing?: string | null
  }
  return (
    String(row.pack_size ?? "").trim() ||
    String(row.custom_pack_size ?? "").trim() ||
    String(row.custom_pack ?? "").trim() ||
    String(row.packing ?? "").trim()
  )
}

const savedOnLabel = (item: SavedListItem): string | null => {
  const row = item as SavedListItem & {
    creation?: string | null
    created_on?: string | null
    saved_on?: string | null
    added_on?: string | null
  }
  const raw =
    row.saved_on ||
    row.added_on ||
    row.created_on ||
    row.creation ||
    (typeof item.cart_data?.creation === "string" ? item.cart_data.creation : "") ||
    ""
  if (!raw) return null
  const short = formatOrderDateShort(String(raw))
  return short === "—" ? null : short
}

const stockLabel = (item: SavedListItem): { text: string; tone: string } | null => {
  const qty = item.actual_qty_based_on_default_sales_uom
  if (typeof qty !== "number" || !Number.isFinite(qty)) return null
  if (qty <= 0) return { text: "Out of stock", tone: "pf-stock-out" }
  return { text: "In stock", tone: "pf-stock-ok" }
}

function WishlistImage({ sources, name }: { sources: string[]; name: string }) {
  const [index, setIndex] = useState(0)
  const sourceKey = sources.join("|")
  const src = sources[index] ?? ""
  const imageSrc = src || NO_IMAGE_SRC

  useEffect(() => {
    setIndex(0)
  }, [sourceKey])

  const handleImageError = () => {
    if (!src) return
    setIndex((current) => current + 1)
  }

  return (
    <span className="pf-photo">
      <img
        src={imageSrc}
        alt={src ? name : "No image available"}
        onError={handleImageError}
      />
    </span>
  )
}

export const WishlistSection = ({ layout = "slider" }: { layout?: "slider" | "grid" }) => {
  const wishlist = useSavedList("wishlist")
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const { cart, addItem, updateItem, removeItem } = useCartContext()
  const { playAddToCartAnimation } = useAddToCartAnimation()
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(false)
  const sectionRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef({ active: false, startX: 0, startScroll: 0, moved: false })
  const { refresh } = wishlist
  const refreshedOnMount = useRef(false)

  useEffect(() => {
    if (refreshedOnMount.current || wishlist.status === "idle") return
    refreshedOnMount.current = true
    if (wishlist.status === "ready") void refresh()
  }, [refresh, wishlist.status])

  const settled = wishlist.status !== "loading" && wishlist.status !== "idle"
  const scrolledToHash = useRef(false)

  useEffect(() => {
    if (!settled || scrolledToHash.current || window.location.hash !== "#wishlist") return
    scrolledToHash.current = true
    const section = sectionRef.current
    if (!section) return
    const header = document.querySelector("header")
    const offset = (header?.getBoundingClientRect().height ?? 96) + 16
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - offset })
  }, [settled])

  const products = useMemo(() => wishlist.items, [wishlist.items])
  const imageCodes = useMemo(
    () => products.map((item) => item.item_code).filter(Boolean),
    [products]
  )
  const { data: itemImageMap } = useItemImageMap(imageCodes)

  const updateScrollState = useCallback(() => {
    const track = trackRef.current
    if (!track) {
      setCanScrollPrev(false)
      setCanScrollNext(false)
      return
    }
    setCanScrollPrev(track.scrollLeft > SCROLL_EDGE_TOLERANCE_PX)
    setCanScrollNext(track.scrollLeft + track.clientWidth < track.scrollWidth - SCROLL_EDGE_TOLERANCE_PX)
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    updateScrollState()
    const resizeObserver = new ResizeObserver(updateScrollState)
    resizeObserver.observe(track)
    return () => resizeObserver.disconnect()
  }, [updateScrollState, products.length, wishlist.status])

  const handleRetry = () => {
    void refresh()
  }

  const handleScrollBy = (direction: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: "smooth" })
  }

  const handleTrackKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault()
      handleScrollBy(1)
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      handleScrollBy(-1)
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (!track || event.button !== 0) return
    const target = event.target
    if (target instanceof Element && target.closest("button, a, input, textarea, select")) return
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startScroll: track.scrollLeft,
      moved: false,
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    const drag = dragRef.current
    if (!track || !drag.active) return
    const delta = event.clientX - drag.startX
    if (!drag.moved && Math.abs(delta) > 6) {
      drag.moved = true
      track.setPointerCapture(event.pointerId)
    }
    if (!drag.moved) return
    track.scrollLeft = drag.startScroll - delta
  }

  const handlePointerUp = () => {
    dragRef.current.active = false
  }

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.moved) return
    event.preventDefault()
    event.stopPropagation()
    dragRef.current.moved = false
  }

  const handleRemove = (item: SavedListItem) => {
    const name = toPlainText(item.item_name || item.item_code)
    wishlist.update(item.item_code, "remove", item).catch((error: unknown) => {
      toast.error(getSavedListErrorMessage(error, `Could not remove ${name} from wishlist.`))
    })
  }

  const handleAdd = async (item: SavedListItem, origin: DOMRect | null) => {
    const pricing = resolveSavedItemPricing(item)
    if (!user || pricing.rate <= 0) {
      toast.error("Price unavailable for this item.")
      return
    }
    playAddToCartAnimation(origin)
    setBusyCode(item.item_code)
    try {
      await addItem({
        item_code: item.item_code,
        qty: 1,
        rate: pricing.rate,
        warehouse: resolvedWarehouse,
        uom: pricing.uom,
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add item to cart.")
    } finally {
      setBusyCode(null)
    }
  }

  const handleQty = async (item: SavedListItem, nextQty: number) => {
    const line = findCartLineByItemCode(cart?.items, item.item_code)
    if (!line) return
    setBusyCode(item.item_code)
    try {
      if (nextQty <= 0) await removeItem(line.name)
      else await updateItem(line.name, { qty: nextQty })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update cart.")
    } finally {
      setBusyCode(null)
    }
  }

  const renderBody = () => {
    if (wishlist.status === "idle") {
      return <p className="pf-wish-empty">Wishlist is not available for this account.</p>
    }

    if (wishlist.status === "loading") {
      return (
        <div className={layout === "grid" ? "pf-wish-grid" : "pf-wish-track"} aria-busy="true" aria-label="Loading wishlist">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="pf-shimmer pf-shimmer-product" />
          ))}
        </div>
      )
    }

    if (wishlist.status === "unavailable") {
      return (
        <p className="pf-wish-empty" role="status">
          {getSavedListErrorMessage(wishlist.error, "Wishlist is not available right now.")}
        </p>
      )
    }

    if (wishlist.status === "error") {
      return (
        <div className="pf-wish-empty" role="alert">
          <p>{getSavedListErrorMessage(wishlist.error, "Could not load your wishlist.")}</p>
          <button type="button" className="pf-btn" onClick={handleRetry}>
            Retry
          </button>
        </div>
      )
    }

    if (products.length === 0) {
      return (
        <div className="pf-wish-empty">
          <p>Your wishlist is empty</p>
          <p>Tap the heart on any product to save it here.</p>
          <Link className="pf-link" href="/products">Browse products</Link>
        </div>
      )
    }

    const cards = products.map((item) => {
      const name = toPlainText(item.item_name || item.item_code)
      const pricing = resolveSavedItemPricing(item)
      const line = findCartLineByItemCode(cart?.items, item.item_code)
      const qty = line?.qty ?? 0
      const busy = busyCode === item.item_code
      const href = `/products/${encodeURIComponent(item.item_code)}`
      const pack = itemPack(item)
      const stock = stockLabel(item)
      const savedOn = savedOnLabel(item)
      return (
        <article key={item.item_code} className="pf-product has-heart">
          <div className="pf-media">
            <button
              type="button"
              className="pf-wish-heart"
              aria-label={`Remove ${name} from wishlist`}
              onClick={() => handleRemove(item)}
            >
              <Heart size={16} fill="currentColor" aria-hidden="true" />
            </button>
            <Link href={href} aria-label={name}>
              <WishlistImage sources={itemImageSources(item, itemImageMap?.[item.item_code])} name={name} />
            </Link>
            <span className="pf-tag pf-tag-top">
              <b>{name}</b>
              {pack || null}
            </span>
            {pricing.rate > 0 ? (
              <span className="pf-tag pf-tag-bottom">
                <b>{formatPrice(pricing.rate, user?.defaultCurrency)}</b>
                {" / "}
                {pricing.uom || "Unit"}
              </span>
            ) : null}
          </div>
          <div className="pf-info">
            {stock ? <b className={stock.tone}>● {stock.text}</b> : null}
            {savedOn ? <span>Saved {savedOn}</span> : null}
            {qty > 0 && line ? (
              <div className="pf-stepper">
                <button
                  type="button"
                  aria-label={`Remove one ${name}`}
                  disabled={busy}
                  onClick={() => handleQty(item, qty - 1)}
                >
                  −
                </button>
                <span>{qty} in cart</span>
                <button
                  type="button"
                  aria-label={`Add one ${name}`}
                  disabled={busy}
                  onClick={() => handleQty(item, qty + 1)}
                >
                  +
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="pf-add"
                disabled={busy || pricing.rate <= 0}
                onClick={(event) => handleAdd(item, event.currentTarget.getBoundingClientRect())}
              >
                Add
              </button>
            )}
          </div>
        </article>
      )
    })

    if (layout === "grid") {
      return <div className="pf-wish-grid">{cards}</div>
    }

    return (
      <div className="pf-wish-slider">
        <button
          type="button"
          className="pf-wish-arrow pf-wish-arrow-prev"
          aria-label="Previous wishlist products"
          disabled={!canScrollPrev}
          onClick={() => handleScrollBy(-1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <div
          ref={trackRef}
          className="pf-wish-track"
          tabIndex={0}
          role="region"
          aria-label="Wishlist products"
          onScroll={updateScrollState}
          onKeyDown={handleTrackKeyDown}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClickCapture={handleClickCapture}
        >
          {cards}
        </div>
        <button
          type="button"
          className="pf-wish-arrow pf-wish-arrow-next"
          aria-label="Next wishlist products"
          disabled={!canScrollNext}
          onClick={() => handleScrollBy(1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div id="wishlist" ref={sectionRef}>
      <div className="pf-head">
        <div>
          <h2>Wishlist</h2>
          <p className="pf-sub">
            Products you saved to order later
            {wishlist.status === "ready" && wishlist.total > 0 ? ` · ${wishlist.total}` : ""}
          </p>
        </div>
        {layout === "slider" ? (
          <Link className="pf-link" href="/wishlist">
            View wishlist
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        ) : (
          <Link className="pf-link" href="/account#wishlist">
            Back to profile
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
      {renderBody()}
    </div>
  )
}
