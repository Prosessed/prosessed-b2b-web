"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import type { FullCartItemResponse } from "@/lib/api/cart"
import { getApiBaseUrl } from "@/lib/api/client"
import { useMostBoughtItems, useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import { Skeleton } from "@/components/ui/skeleton"
import { SavedForLaterSection } from "@/components/wishlist/saved-for-later-section"
import { useCartContext } from "@/lib/cart/context"
import { findCartLineByItemCode, normalizeItemCode } from "@/lib/cart/utils"
import { parseQtyInput, zeroPriceNotice, resolveOrderAgainRow } from "@/lib/cart/rules"
import { cartSummary } from "@/lib/cart/server-cart"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { formatPrice } from "@/lib/utils/currency"
import { toLocalISODate } from "@/lib/utils/date"
import { toPlainText } from "@/lib/utils/html"
import { getFirstImageUrl, getThumbnailImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import {
  getSavedListErrorMessage,
  resolveSavedItemPricing,
  type SavedListItem,
} from "@/lib/api/wishlist"
import { useSavedList } from "@/lib/wishlist/context"
import "./cart.css"

const IconBack = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M19 12H5M11 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconTrash = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

type IconHeartProps = { filled?: boolean }

const IconHeart = ({ filled = false }: IconHeartProps) => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden
  >
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" strokeLinejoin="round" />
  </svg>
)

const IconMinus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M5 12h14" strokeLinecap="round" />
  </svg>
)

const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M12 5v14M5 12h14" strokeLinecap="round" />
  </svg>
)

const IconChevL = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconChevR = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconLock = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
  </svg>
)

const EmptyCartArt = () => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    className="empty2-art"
    src="/illustrations/no-products-box.svg"
    alt=""
    width={200}
    height={160}
  />
)

/**
 * Delivery date for place-order API (no date picker in UI).
 * ERP requires Expected Delivery Date after Sales Order / transaction date,
 * so send tomorrow. My Orders pads its endDate so these SOs still list.
 */
const defaultDeliveryISO = () => {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return toLocalISODate(d)
}

/** Snapshot used by Remove / Clear cart undo. Not persisted as Save for later. */
const toSaved = (item: FullCartItemResponse) => ({
  item_code: item.item_code,
  item_name: toPlainText(item.item_name) || item.item_code,
  qty: item.qty || 1,
  rate: item.rate || 0,
  uom: item.uom,
  warehouse: item.warehouse,
  image: item.image,
  amount: item.amount,
  note: item.custom_quotation_item_details,
})

/** Matches the cp-heart-pop animation in cart.css. */
const SAVE_ANIMATION_MS = 450

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback

export default function CartPageInner() {
  const router = useRouter()
  const { user, isAuthenticated } = useAuth()
  const currency = user?.defaultCurrency ?? "AUD"
  const {
    cart,
    isLoading,
    setUseFullCart,
    refreshCart,
    updateItem,
    removeItem,
    clearCartItems,
    addItems,
    placeOrder,
    syncError,
    retrySync,
  } = useCartContext()

  const savedList = useSavedList("save_for_later")
  const { activate: activateSavedList, refresh: refreshSavedList } = savedList
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const [savedBusyCode, setSavedBusyCode] = useState<string | null>(null)
  const savedBusyRef = useRef(false)
  const [savingLineId, setSavingLineId] = useState<string | null>(null)
  /** Saved items shown in the cart while their move syncs with the server. */
  const [movingItems, setMovingItems] = useState<Record<string, SavedListItem>>({})
  const movingCodesRef = useRef(new Set<string>())
  const savedRefreshedRef = useRef(false)
  const savedToastIdsRef = useRef<Array<string | number>>([])

  useEffect(() => {
    const toastIds = savedToastIdsRef.current
    return () => {
      toastIds.forEach((id) => toast.dismiss(id))
    }
  }, [])

  useEffect(() => {
    activateSavedList()
  }, [activateSavedList])

  useEffect(() => {
    if (savedRefreshedRef.current || savedList.status === "idle") return
    savedRefreshedRef.current = true
    if (savedList.status === "ready") void refreshSavedList()
  }, [refreshSavedList, savedList.status])

  const [qtyEdits, setQtyEdits] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [poNumber, setPoNumber] = useState("")
  const suggestRailRef = useRef<HTMLDivElement | null>(null)
  const [orderNote, setOrderNote] = useState("")
  const [placing, setPlacing] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [cartPageLoading, setCartPageLoading] = useState(true)
  const refreshCartRef = useRef(refreshCart)
  refreshCartRef.current = refreshCart

  useEffect(() => {
    let cancelled = false
    setCartPageLoading(true)
    setUseFullCart(true)
    void refreshCartRef.current().finally(() => {
      if (!cancelled) setCartPageLoading(false)
    })
    return () => {
      cancelled = true
      setUseFullCart(false)
    }
  }, [setUseFullCart])

  // Take the server's note only when it changes, so cart edits keep what is being typed.
  const serverNote = cart?.custom_quotation_detail_notes
  useEffect(() => {
    if (serverNote === undefined) return
    setOrderNote(serverNote ?? "")
  }, [serverNote])

  const cartItems = useMemo(() => {
    const lines = cart?.items ?? []
    const moving = Object.values(movingItems)
    if (moving.length === 0) return lines

    const enriched = lines.map((line) => {
      const source = movingItems[normalizeItemCode(line.item_code)]
      if (!source) return line
      return {
        ...line,
        item_name:
          line.item_name && line.item_name !== line.item_code ? line.item_name : source.item_name,
        image: line.image || getFirstImageUrl(source.image),
        item_group: line.item_group || source.item_group || "",
      }
    })
    const pending = moving
      .filter((source) => !findCartLineByItemCode(lines, source.item_code))
      .map((source): FullCartItemResponse => {
        const { rate, uom } = resolveSavedItemPricing(source)
        return {
          name: `optimistic-${source.item_code}`,
          item_code: source.item_code,
          item_name: source.item_name,
          image: getFirstImageUrl(source.image),
          item_group: source.item_group || "",
          qty: 1,
          rate,
          amount: rate,
          uom,
          warehouse: source.warehouse || "",
          discount_percentage: 0,
          discount_amount: 0,
          price_list_rate: source.price_list_rate || rate,
        }
      })
    return [...enriched, ...pending]
  }, [cart?.items, movingItems])

  const itemCount = cartItems.length
  const unitCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [cartItems]
  )
  const pendingMoveTotal = cartItems
    .slice(cart?.items?.length ?? 0)
    .reduce((sum, item) => sum + (item.amount || 0), 0)
  const { subtotal, gst, total: estimatedTotal } = cartSummary(cart, pendingMoveTotal)
  const totalLabel = gst === null ? "Total before GST" : "Estimated total"

  const grouped = useMemo(() => {
    const map = new Map<string, FullCartItemResponse[]>()
    cartItems.forEach((item) => {
      const key = item.item_group || "Other"
      const list = map.get(key) ?? []
      list.push(item)
      map.set(key, list)
    })
    return [...map.entries()].map(([groupName, items]) => ({ groupName, items }))
  }, [cartItems])

  // TODO(api): dedicated “order again” feed — using most-bought as stand-in.
  const { data: mostBought } = useMostBoughtItems(
    user && !cartPageLoading
      ? { page: 1, page_size: 24, time_frame: "6 months", min_purchase_count: 1 }
      : undefined
  )

  const suggestions = useMemo(() => {
    // Only hide lines already in the cart — saved-for-later used to wipe most of the rail.
    const inCart = new Set(
      cartItems.map((i) => normalizeItemCode(i.item_code)).filter(Boolean)
    )
    const rawItems =
      mostBought?.message?.items ||
      mostBought?.message?.data ||
      mostBought?.items ||
      mostBought?.data ||
      []
    const rows = Array.isArray(rawItems) ? rawItems : []
    const seen = new Set<string>()
    const out: {
      item_code: string
      item_name: string
      rate: number
      image: string | string[] | null
      uom?: string
    }[] = []

    for (const row of rows as Record<string, unknown>[]) {
      const item_code = String(row.item_code ?? row.name ?? "").trim()
      const key = normalizeItemCode(item_code)
      if (!key || inCart.has(key) || seen.has(key)) continue
      seen.add(key)
      out.push({
        item_code,
        item_name: String(row.item_name ?? row.name ?? item_code),
        // Price and unit must come from the same unit row.
        ...resolveOrderAgainRow(row),
        image: (row.image ?? row.website_image ?? null) as string | string[] | null,
      })
      if (out.length >= 12) break
    }
    return out
  }, [mostBought, cartItems])

  const imgSrc = (image: string | string[] | null | undefined) =>
    getThumbnailImageUrl(getFirstImageUrl(image), getApiBaseUrl()) || NO_IMAGE_SRC

  const clearQtyEdit = useCallback((itemId: string) => {
    setQtyEdits((p) => {
      const n = { ...p }
      delete n[itemId]
      return n
    })
  }, [])

  const commitQty = useCallback(
    async (itemId: string, currentQty: number) => {
      const next = parseQtyInput(qtyEdits[itemId] ?? "")
      // An ignored entry is dropped so the box shows the real quantity again.
      if (next === null || next === currentQty) {
        clearQtyEdit(itemId)
        return
      }
      setBusyId(itemId)
      try {
        await updateItem(itemId, { qty: next })
      } catch (e: unknown) {
        toast.error(errorText(e, "Could not update the quantity."))
      } finally {
        setBusyId(null)
        clearQtyEdit(itemId)
      }
    },
    [qtyEdits, updateItem, clearQtyEdit]
  )

  const handleQtyStep = async (item: FullCartItemResponse, next: number) => {
    const qty = parseQtyInput(String(next))
    if (qty === null) return
    clearQtyEdit(item.name)
    setBusyId(item.name)
    try {
      await updateItem(item.name, { qty })
    } catch (e: unknown) {
      toast.error(errorText(e, "Could not update the quantity."))
    } finally {
      setBusyId(null)
    }
  }

  /** Undo for Remove and Clear cart. One unpriced line must not block the rest. */
  const restoreLines = async (lines: ReturnType<typeof toSaved>[]) => {
    const priced = lines.filter((line) => line.rate > 0)
    const skipped = lines.filter((line) => !(line.rate > 0)).map((line) => line.item_name)
    try {
      await addItems(
        priced.map((line) => ({
          item_code: line.item_code,
          qty: line.qty,
          rate: line.rate,
          uom: line.uom,
          warehouse: line.warehouse || user?.defaultWarehouse || "",
          ...(line.note ? { custom_quotation_item_details: line.note } : {}),
        })),
        { silent: true }
      )
    } catch (e: unknown) {
      toast.error(errorText(e, "Could not restore your items."))
      return
    }
    if (skipped.length) {
      toast.error(`Could not restore ${skipped.join(", ")}: no price available.`)
    }
  }

  const handleRemove = async (item: FullCartItemResponse) => {
    const snapshot = toSaved(item)
    setBusyId(item.name)
    try {
      await removeItem(item.name)
      toast.message("Removed from cart", {
        action: {
          label: "Undo",
          onClick: () => void restoreLines([snapshot]),
        },
      })
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not remove item.")
    } finally {
      setBusyId(null)
    }
  }

  const runSavedAction = async (itemCode: string, action: () => Promise<void>) => {
    if (savedBusyRef.current) return
    savedBusyRef.current = true
    setSavedBusyCode(normalizeItemCode(itemCode))
    try {
      await action()
    } finally {
      savedBusyRef.current = false
      setSavedBusyCode(null)
    }
  }

  const handleSaveForLater = async (item: FullCartItemResponse) => {
    if (busyId || placing) return
    const snapshot = toSaved(item)
    const alreadySaved = savedList.has(item.item_code)
    const placeholder: SavedListItem = {
      item_code: item.item_code,
      item_name: snapshot.item_name,
      image: item.image,
      warehouse: item.warehouse,
      rate: item.rate,
      price_list_rate: item.price_list_rate,
      uom: item.uom,
      item_group: item.item_group,
    }

    const handleUndoSave = () =>
      runSavedAction(snapshot.item_code, async () => {
        try {
          await addItems([
            {
              item_code: snapshot.item_code,
              qty: snapshot.qty,
              rate: snapshot.rate,
              uom: snapshot.uom,
              warehouse: snapshot.warehouse || user?.defaultWarehouse || "",
              ...(item.custom_quotation_item_details
                ? { custom_quotation_item_details: item.custom_quotation_item_details }
                : {}),
            },
          ], { silent: true })
        } catch (e: unknown) {
          toast.error(errorText(e, "Could not move item back to cart."))
          return
        }
        if (alreadySaved) return
        try {
          await savedList.update(snapshot.item_code, "remove")
        } catch {
          toast.error("Item is back in your cart, but is still saved for later.")
        }
      })

    await runSavedAction(item.item_code, async () => {
      setBusyId(item.name)
      setSavingLineId(item.name)
      const animationDone = new Promise<void>((resolve) => {
        window.setTimeout(resolve, SAVE_ANIMATION_MS)
      })
      try {
        try {
          await savedList.update(item.item_code, "add", placeholder)
        } catch (e: unknown) {
          toast.error(getSavedListErrorMessage(e, "Could not save item for later."))
          return
        }
        await animationDone
        try {
          await removeItem(item.name)
        } catch (e: unknown) {
          if (!alreadySaved) {
            await savedList.update(item.item_code, "remove").catch(() => undefined)
          }
          toast.error(errorText(e, "Could not remove item from cart."))
          return
        }
        savedToastIdsRef.current.push(
          toast.message("Saved for later", {
            // The cart only accepts lines with a price, so unpriced lines can't be restored.
            action:
              snapshot.rate > 0
                ? { label: "Undo", onClick: () => void handleUndoSave() }
                : undefined,
          })
        )
      } finally {
        setSavingLineId(null)
        setBusyId(null)
      }
    })
  }

  const handleMoveToCart = async (savedItem: SavedListItem) => {
    const code = normalizeItemCode(savedItem.item_code)
    if (placing || savedBusyRef.current || movingCodesRef.current.has(code)) return
    const existing = findCartLineByItemCode(cart?.items ?? [], savedItem.item_code)
    const inCart = existing && !existing.name.startsWith("optimistic-") ? existing : undefined
    const { uom, rate } = resolveSavedItemPricing(savedItem)
    if (!inCart && rate <= 0) {
      toast.error("Price unavailable for this item.")
      return
    }

    const toastId = `move-to-cart-${code}`
    movingCodesRef.current.add(code)
    setMovingItems((prev) => ({ ...prev, [code]: savedItem }))
    if (inCart) {
      toast.message("Already in your cart. Removed from Saved for later.", { id: toastId })
    } else {
      toast.success("Moved to cart", { id: toastId })
    }

    try {
      if (!inCart) {
        try {
          await addItems([
            {
              item_code: savedItem.item_code,
              qty: 1,
              rate,
              uom,
              warehouse:
                savedItem.warehouse ||
                warehousesData?.default_warehouse ||
                user?.defaultWarehouse ||
                "",
            },
          ], { silent: true })
        } catch (e: unknown) {
          toast.error(errorText(e, "Could not move to cart."), { id: toastId })
          return
        }
      }
      // The saved list hides this item right away, so the cart line can unlock now.
      savedList.update(savedItem.item_code, "remove").catch(() => {
        toast.error("Item is in your cart, but could not be removed from Saved for later.", {
          id: toastId,
        })
      })
    } finally {
      movingCodesRef.current.delete(code)
      setMovingItems((prev) => {
        const next = { ...prev }
        delete next[code]
        return next
      })
    }
  }

  const handleRemoveSaved = async (savedItem: SavedListItem) => {
    const handleUndoRemove = () =>
      runSavedAction(savedItem.item_code, async () => {
        try {
          await savedList.update(savedItem.item_code, "add", savedItem)
        } catch (e: unknown) {
          toast.error(getSavedListErrorMessage(e, "Could not restore saved item."))
        }
      })

    await runSavedAction(savedItem.item_code, async () => {
      try {
        await savedList.update(savedItem.item_code, "remove")
        savedToastIdsRef.current.push(
          toast.message("Removed from saved items", {
            action: { label: "Undo", onClick: () => void handleUndoRemove() },
          })
        )
      } catch (e: unknown) {
        toast.error(getSavedListErrorMessage(e, "Could not remove saved item."))
      }
    })
  }

  const handleRetrySaved = () => {
    void refreshSavedList()
  }

  const handleClearCart = async () => {
    if (!cartItems.length || movingCodesRef.current.size > 0) return
    const snapshot = cartItems.map(toSaved)
    try {
      await clearCartItems()
      toast.message("Cart cleared", {
        action: {
          label: "Undo",
          onClick: () => void restoreLines(snapshot),
        },
      })
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not clear cart.")
    }
  }

  const handleAddSuggestion = async (row: {
    item_code: string
    rate: number
    uom?: string
  }) => {
    if (!row.rate || row.rate <= 0) {
      toast.error("Price unavailable for this item.")
      return
    }
    try {
      await addItems([
        {
          item_code: row.item_code,
          qty: 1,
          rate: row.rate,
          uom: row.uom,
          warehouse: user?.defaultWarehouse || "",
        },
      ])
      toast.success("Added to cart")
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not add item.")
    }
  }

  const handlePlaceOrder = async () => {
    if (movingCodesRef.current.size > 0) return
    if (!cartItems.length) {
      setSubmitError("Your cart is empty. Add items before placing an order.")
      return
    }
    setPlacing(true)
    setSubmitError("")
    try {
      // Delivery date field removed from UI — API still requires a date.
      await placeOrder({
        delivery_date: defaultDeliveryISO(),
        note: orderNote,
        po_no: poNumber,
      })
      router.push("/orders?placed=1")
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : "Failed to place order. Please try again.")
      setPlacing(false)
    }
  }

  const plexClass = `${ibmPlexSans.variable} ${ibmPlexSans.className} cp`

  if (!isAuthenticated || !user) {
    return (
      <div className={plexClass}>
        <div className="cp-inner body">
          <div className="empty2" role="status" aria-live="polite">
            <EmptyCartArt />
            <h2>Sign in to view your cart</h2>
            <p>Use your account to review items and place an order.</p>
            <Link className="btn pri" href="/login">
              Sign in
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const savedLoading = savedList.status === "loading"
  const movingCount = Object.keys(movingItems).length
  if ((isLoading && movingCount === 0) || cartPageLoading || (itemCount === 0 && savedLoading)) {
    return (
      <div className={plexClass}>
        <div className="cp-inner body" aria-busy="true" aria-live="polite">
          <div className="flex flex-col gap-4 py-6">
            <Skeleton className="h-8 w-44" aria-label="Loading cart" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </div>
    )
  }

  const emptyCart = itemCount === 0
  const freeNotice = zeroPriceNotice(cart?.items ?? [])
  const orderBlocked = Boolean(syncError)
  const canSaveForLater = savedList.status === "ready"
  const showSaveForLater = canSaveForLater || savedLoading
  const savedItems = canSaveForLater
    ? savedList.items.filter((row) => !movingItems[normalizeItemCode(row.item_code)])
    : []
  const hiddenSavedCount = canSaveForLater ? savedList.items.length - savedItems.length : 0
  const savedFailed = savedList.status === "error"
  const fullyEmpty = emptyCart && savedItems.length === 0 && !savedFailed && !savedBusyCode

  return (
    <div className={plexClass}>
      <div className="cp-inner">
        <div className={`body${fullyEmpty ? " nodata" : ""}`}>
          {fullyEmpty ? (
            <>
              <div className="head">
                <div>
                  <h1>Shopping cart</h1>
                  <div className="sub">Review items and place an order</div>
                </div>
              </div>
              <div className="empty2" role="status" aria-live="polite">
                <EmptyCartArt />
                <h2>Your cart is empty</h2>
                <p>
                  Once you add products they will appear here, so you can review quantities and
                  place an order.
                </p>
                <Link className="btn pri" href="/products">
                  Start shopping
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="head">
                <div>
                  <h1>Shopping cart</h1>
                  <div className="sub">
                    {emptyCart
                      ? "No items in cart"
                      : `${itemCount} item${itemCount === 1 ? "" : "s"} · ${unitCount} unit${unitCount === 1 ? "" : "s"}`}
                  </div>
                </div>
                <div className="hact">
                  <Link className="btn" href="/products">
                    <IconBack />
                    Continue shopping
                  </Link>
                  {!emptyCart ? (
                    <button
                      type="button"
                      className="lk dg clr"
                      disabled={movingCount > 0}
                      onClick={() => void handleClearCart()}
                    >
                      <IconTrash />
                      Clear cart
                    </button>
                  ) : null}
                </div>
              </div>

              {syncError ? (
                <div className="err flex flex-wrap items-center gap-3" role="alert">
                  <span>Your latest changes are not saved yet. {syncError}</span>
                  <button type="button" className="btn" onClick={() => void retrySync()}>
                    Retry
                  </button>
                </div>
              ) : null}
              {freeNotice ? (
                <div className="err" role="status">
                  {freeNotice}
                </div>
              ) : null}

              <div className={`cwrap${emptyCart ? " solo" : ""}`}>
                <div className="cmain">
                  {!emptyCart ? (
                    <section className="clist grp" aria-label="Cart items">
                      {grouped.map((group) => (
                        <div key={group.groupName}>
                          <div className="gh">
                            <h3>{group.groupName}</h3>
                            <span>
                              {group.items.length} item{group.items.length === 1 ? "" : "s"}
                            </span>
                          </div>
                          {group.items.map((item) => {
                            const name = toPlainText(item.item_name) || item.item_code
                            const qty = item.qty || 1
                            const showBreakdown = qty > 1
                            const isSaving = savingLineId === item.name
                            const isMoving = Boolean(movingItems[normalizeItemCode(item.item_code)])
                            const lineLocked = busyId === item.name || isMoving
                            return (
                              <article className={`cl${isSaving ? " saving" : ""}`} key={item.name}>
                                <div className="th">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={imgSrc(item.image)} alt="" />
                                </div>
                                <div className="info">
                                  <h3 title={name}>{name}</h3>
                                  <div className="meta">
                                    <span>SKU {item.item_code}</span>
                                  </div>
                                  <div className="unit">
                                    {formatPrice(item.rate ?? 0, currency)}{" "}
                                    <small>per {item.uom || "unit"}</small>
                                  </div>
                                  <div className="links">
                                    {showSaveForLater ? (
                                      <button
                                        type="button"
                                        className={`lk${isSaving ? " hrt-on" : ""}`}
                                        disabled={
                                          !canSaveForLater ||
                                          Boolean(busyId) ||
                                          Boolean(savedBusyCode) ||
                                          placing ||
                                          isMoving ||
                                          item.name.startsWith("optimistic-")
                                        }
                                        aria-label={`Save ${name} for later`}
                                        aria-busy={isSaving}
                                        onClick={() => void handleSaveForLater(item)}
                                      >
                                        <IconHeart filled={isSaving} />
                                        {isSaving ? "Saving…" : "Save for later"}
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      className="lk dg"
                                      disabled={lineLocked}
                                      onClick={() => void handleRemove(item)}
                                    >
                                      <IconTrash />
                                      Remove
                                    </button>
                                  </div>
                                </div>
                                <div className="qty" role="group" aria-label="Quantity">
                                  <button
                                    type="button"
                                    aria-label="Decrease quantity"
                                    disabled={lineLocked || qty <= 1}
                                    onClick={() => void handleQtyStep(item, qty - 1)}
                                  >
                                    <IconMinus />
                                  </button>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label="Quantity"
                                    readOnly={isMoving}
                                    value={qtyEdits[item.name] ?? String(qty)}
                                    onChange={(e) =>
                                      setQtyEdits((p) => ({ ...p, [item.name]: e.target.value }))
                                    }
                                    onBlur={() => void commitQty(item.name, qty)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") e.currentTarget.blur()
                                    }}
                                  />
                                  <button
                                    type="button"
                                    aria-label="Increase quantity"
                                    disabled={lineLocked}
                                    onClick={() => void handleQtyStep(item, qty + 1)}
                                  >
                                    <IconPlus />
                                  </button>
                                </div>
                                <div className="lt">
                                  <b>{formatPrice(item.amount ?? 0, currency)}</b>
                                  {showBreakdown ? (
                                    <small>
                                      {qty} × {formatPrice(item.rate ?? 0, currency)}
                                    </small>
                                  ) : null}
                                </div>
                              </article>
                            )
                          })}
                        </div>
                      ))}
                      <div className="cft">
                        <span>Need something else?</span>
                        <Link className="btn" href="/products">
                          <IconPlus />
                          Add more products
                        </Link>
                      </div>
                    </section>
                  ) : (
                    <div className="empty2 slim" role="status" aria-live="polite">
                      <EmptyCartArt />
                      <h2>Your cart is empty</h2>
                      <p>Add products to your cart, or keep shopping.</p>
                      <Link className="btn pri" href="/products">
                        Continue shopping
                      </Link>
                    </div>
                  )}
                </div>

                {savedFailed ? (
                  <section className="saved" aria-label="Saved for later">
                    <h2>Saved for later</h2>
                    <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
                      <p className="text-sm text-[var(--cp-muted)]">
                        {getSavedListErrorMessage(savedList.error, "Could not load your saved items.")}
                      </p>
                      <button type="button" className="btn" onClick={handleRetrySaved}>
                        Retry
                      </button>
                    </div>
                  </section>
                ) : null}

                {savedLoading && !emptyCart ? (
                  <section className="saved" aria-label="Saved for later" aria-busy="true">
                    <h2>Saved for later</h2>
                    <Skeleton className="mt-3 h-12 w-full" />
                  </section>
                ) : null}

                {canSaveForLater ? (
                  <SavedForLaterSection
                    items={savedItems}
                    total={Math.max(savedItems.length, savedList.total - hiddenSavedCount)}
                    currency={currency}
                    busyCode={savedBusyCode}
                    moveDisabled={placing}
                    isInCart={(itemCode) => Boolean(findCartLineByItemCode(cartItems, itemCode))}
                    onMoveToCart={(row) => void handleMoveToCart(row)}
                    onRemove={(row) => void handleRemoveSaved(row)}
                  />
                ) : null}

                {!emptyCart ? (
                  <aside className="cside">
                    <div className="sumc">
                      <h2>Order summary</h2>
                      <dl>
                        <div>
                          <dt>
                            Subtotal <small>({unitCount} units)</small>
                          </dt>
                          <dd>{formatPrice(subtotal, currency)}</dd>
                        </div>
                        <div>
                          <dt>GST</dt>
                          <dd>{gst === null ? "Added once saved" : formatPrice(gst, currency)}</dd>
                        </div>
                      </dl>
                      <div className="tot">
                        <span>{totalLabel}</span>
                        <b>{formatPrice(estimatedTotal, currency)}</b>
                      </div>

                      <div className="fld">
                        <label htmlFor="po">
                          Purchase order no. <em>(optional)</em>
                        </label>
                        <input
                          id="po"
                          type="text"
                          placeholder="e.g. PO-10452"
                          value={poNumber}
                          onChange={(e) => setPoNumber(e.target.value)}
                        />
                      </div>
                      <div className="fld">
                        <label htmlFor="nt">
                          Order note <em>(optional)</em>
                        </label>
                        <textarea
                          id="nt"
                          rows={2}
                          placeholder="Delivery instructions, etc."
                          value={orderNote}
                          onChange={(e) => setOrderNote(e.target.value)}
                        />
                      </div>

                      {submitError ? <div className="err">{submitError}</div> : null}

                      <button
                        type="button"
                        className="btn pri go"
                        disabled={placing || movingCount > 0 || Boolean(savedBusyCode) || orderBlocked}
                        onClick={() => void handlePlaceOrder()}
                      >
                        {placing ? "Placing order…" : "Place the order"}
                      </button>
                      <Link className="back" href="/products">
                        <IconBack />
                        Continue shopping
                      </Link>
                      <p className="sec">
                        <IconLock />
                        Prices are in {currency} and billed to your account on invoice.
                      </p>
                    </div>
                  </aside>
                ) : null}

                {suggestions.length > 0 ? (
                  <section className="sug" aria-label="Order again">
                    <div className="sug-head">
                      <div>
                        <h2>Order again</h2>
                        <p>Items from your previous orders</p>
                      </div>
                      {suggestions.length > 3 ? (
                        <div className="sug-nav">
                          <button
                            type="button"
                            className="sug-btn"
                            aria-label="Previous suggestions"
                            onClick={() => {
                              const el = suggestRailRef.current
                              if (!el) return
                              el.scrollBy({ left: -el.clientWidth * 0.8, behavior: "smooth" })
                            }}
                          >
                            <IconChevL />
                          </button>
                          <button
                            type="button"
                            className="sug-btn"
                            aria-label="Next suggestions"
                            onClick={() => {
                              const el = suggestRailRef.current
                              if (!el) return
                              el.scrollBy({ left: el.clientWidth * 0.8, behavior: "smooth" })
                            }}
                          >
                            <IconChevR />
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <div className="sslider" ref={suggestRailRef}>
                      {suggestions.map((row) => (
                        <div className="sc" key={row.item_code}>
                          <div className="th">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={imgSrc(row.image)} alt="" />
                          </div>
                          <div className="nm" title={row.item_name}>
                            {row.item_name}
                          </div>
                          <div className="row">
                            <b>
                              {formatPrice(row.rate, currency)} <small>per {row.uom}</small>
                            </b>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => void handleAddSuggestion(row)}
                            >
                              <IconPlus />
                              Add
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>

              {!emptyCart ? (
                <div className="mbar">
                  <div>
                    <small>{totalLabel}</small>
                    <b>{formatPrice(estimatedTotal, currency)}</b>
                  </div>
                  <button
                    type="button"
                    className="btn pri"
                    disabled={placing || movingCount > 0 || Boolean(savedBusyCode) || orderBlocked}
                    onClick={() => void handlePlaceOrder()}
                  >
                    {placing ? "Placing…" : "Place order"}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
