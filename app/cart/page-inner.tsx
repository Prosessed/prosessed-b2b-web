"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import type { FullCartItemResponse } from "@/lib/api/cart"
import { getApiBaseUrl } from "@/lib/api/client"
import { useMostBoughtItems } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { normalizeItemCode } from "@/lib/cart/utils"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { formatPrice } from "@/lib/utils/currency"
import { toLocalISODate } from "@/lib/utils/date"
import { toPlainText } from "@/lib/utils/html"
import { getDisplayImageUrl, getFirstImageUrl } from "@/lib/utils/image-url"
// Save for later is disabled for this release — localStorage can drift from the ERP cart.
// import {
//   readSavedForLater,
//   writeSavedForLater,
//   type SavedCartItem,
// } from "@/features/cart/saved-for-later"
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

// Save for later is disabled for this release.
// const IconHeart = ({ filled = false }: { filled?: boolean }) => (
//   <svg
//     width="15"
//     height="15"
//     viewBox="0 0 24 24"
//     fill={filled ? "currentColor" : "none"}
//     stroke="currentColor"
//     strokeWidth="2"
//     aria-hidden
//   >
//     <path
//       d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
//       strokeLinejoin="round"
//     />
//   </svg>
// )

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

// Save for later is disabled for this release.
// const IconCart = () => (
//   <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
//     <circle cx="9" cy="20" r="1.4" />
//     <circle cx="18" cy="20" r="1.4" />
//     <path d="M2 3h3l2.7 11.5a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.1L21 7H6" strokeLinejoin="round" />
//   </svg>
// )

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
})

export default function CartPageInner() {
  const router = useRouter()
  const { user, isAuthenticated } = useAuth()
  const currency = user?.defaultCurrency ?? "AUD"
  // const customerId = user?.customerId ?? ""
  const {
    cart,
    isLoading,
    setUseFullCart,
    updateItem,
    removeItem,
    addItems,
    updateCart,
    placeOrder,
  } = useCartContext()

  // Save for later is disabled for this release.
  // const [saved, setSaved] = useState<SavedCartItem[]>([])
  const [qtyEdits, setQtyEdits] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  // const [heartingId, setHeartingId] = useState<string | null>(null)
  const [poNumber, setPoNumber] = useState("")
  const suggestRailRef = useRef<HTMLDivElement | null>(null)
  // /** SKUs mid Save-for-later — reconcile must not wipe these while still in cart. */
  // const saveInFlightCodesRef = useRef<Set<string>>(new Set())
  const [orderNote, setOrderNote] = useState("")
  const [placing, setPlacing] = useState(false)
  const [submitError, setSubmitError] = useState("")

  useEffect(() => {
    setUseFullCart(true)
    return () => setUseFullCart(false)
  }, [setUseFullCart])

  // Save for later is disabled — do not read b2b.cart.saved.* from localStorage.
  // useEffect(() => {
  //   if (!customerId) return
  //
  //   const syncSaved = () => {
  //     setSaved(readSavedForLater(customerId))
  //   }
  //
  //   syncSaved()
  //
  //   const handleStorage = (e: StorageEvent) => {
  //     if (!e.key || !e.key.startsWith("b2b.cart.saved.")) return
  //     syncSaved()
  //   }
  //   const handleVisible = () => {
  //     if (document.visibilityState === "visible") syncSaved()
  //   }
  //
  //   window.addEventListener("storage", handleStorage)
  //   document.addEventListener("visibilitychange", handleVisible)
  //   window.addEventListener("focus", syncSaved)
  //   return () => {
  //     window.removeEventListener("storage", handleStorage)
  //     document.removeEventListener("visibilitychange", handleVisible)
  //     window.removeEventListener("focus", syncSaved)
  //   }
  // }, [customerId])

  useEffect(() => {
    if (!cart) return
    setOrderNote(cart.custom_quotation_detail_notes ?? "")
  }, [cart])

  // const persistSaved = useCallback(
  //   (next: SavedCartItem[]) => {
  //     setSaved(next)
  //     if (customerId) writeSavedForLater(customerId, next)
  //   },
  //   [customerId]
  // )
  //
  // const savedCodes = useMemo(
  //   () =>
  //     new Set(
  //       saved.map((row) => normalizeItemCode(row.item_code)).filter(Boolean)
  //     ),
  //   [saved]
  // )

  // Save for later is disabled — show every ERP cart line.
  const cartItems = useMemo(() => cart?.items ?? [], [cart?.items])

  // const savedVisible = saved

  const itemCount = cartItems.length
  const unitCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [cartItems]
  )
  const subtotal = cart?.total ?? cartItems.reduce((sum, item) => sum + (item.amount || 0), 0)
  const gst = cart?.total_taxes_and_charges ?? 0
  const estimatedTotal = cart?.grand_total ?? subtotal + gst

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
    user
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
        rate: Number(row.price_list_rate ?? row.rate ?? row.standard_rate ?? 0) || 0,
        image: (row.image ?? row.website_image ?? null) as string | string[] | null,
        uom: row.stock_uom != null ? String(row.stock_uom) : undefined,
      })
      if (out.length >= 12) break
    }
    return out
  }, [mostBought, cartItems])

  const imgSrc = (image: string | string[] | null | undefined) =>
    getDisplayImageUrl(getFirstImageUrl(image), getApiBaseUrl()) || "/placeholder.svg"

  const commitQty = useCallback(
    async (itemId: string, currentQty: number) => {
      const raw = (qtyEdits[itemId] ?? "").trim()
      if (!raw) {
        setQtyEdits((p) => {
          const n = { ...p }
          delete n[itemId]
          return n
        })
        return
      }
      const next = Math.floor(Number(raw))
      if (!Number.isFinite(next) || next < 1) {
        setQtyEdits((p) => ({ ...p, [itemId]: String(currentQty) }))
        return
      }
      if (next === currentQty) {
        setQtyEdits((p) => {
          const n = { ...p }
          delete n[itemId]
          return n
        })
        return
      }
      setBusyId(itemId)
      try {
        await updateItem(itemId, { qty: next })
      } finally {
        setBusyId(null)
        setQtyEdits((p) => {
          const n = { ...p }
          delete n[itemId]
          return n
        })
      }
    },
    [qtyEdits, updateItem]
  )

  const handleQtyStep = async (item: FullCartItemResponse, next: number) => {
    if (next < 1) return
    setBusyId(item.name)
    try {
      await updateItem(item.name, { qty: next })
    } finally {
      setBusyId(null)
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
          onClick: () => {
            void addItems([
              {
                item_code: snapshot.item_code,
                qty: snapshot.qty,
                rate: snapshot.rate,
                uom: snapshot.uom,
                warehouse: snapshot.warehouse || user?.defaultWarehouse || "",
              },
            ])
          },
        },
      })
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Could not remove item.")
    } finally {
      setBusyId(null)
    }
  }

  // Save for later is disabled for this release.
  // const handleSaveForLater = async (item: FullCartItemResponse) => {
  //   if (busyId || heartingId) return
  //   const snapshot = toSaved(item)
  //   const previousSaved = saved
  //   const codeKey = normalizeItemCode(snapshot.item_code)
  //   const nextSaved = [
  //     snapshot,
  //     ...previousSaved.filter(
  //       (s) => normalizeItemCode(s.item_code) !== codeKey
  //     ),
  //   ]
  //   setHeartingId(item.name)
  //   await new Promise<void>((resolve) => {
  //     window.setTimeout(resolve, 180)
  //   })
  //   setBusyId(item.name)
  //   if (codeKey) saveInFlightCodesRef.current.add(codeKey)
  //   persistSaved(nextSaved)
  //   try {
  //     await removeItem(item.name)
  //     toast.message("Saved for later", {
  //       action: {
  //         label: "Undo",
  //         onClick: () => {
  //           persistSaved(previousSaved)
  //           void addItems([
  //             {
  //               item_code: snapshot.item_code,
  //               qty: snapshot.qty,
  //               rate: snapshot.rate,
  //               uom: snapshot.uom,
  //               warehouse: snapshot.warehouse || user?.defaultWarehouse || "",
  //             },
  //           ])
  //         },
  //       },
  //     })
  //   } catch (e: unknown) {
  //     persistSaved(previousSaved)
  //     toast.error(e instanceof Error ? e.message : "Could not save item.")
  //   } finally {
  //     if (codeKey) saveInFlightCodesRef.current.delete(codeKey)
  //     setHeartingId(null)
  //     setBusyId(null)
  //   }
  // }
  //
  // const handleMoveToCart = async (savedItem: SavedCartItem) => {
  //   if (busyId) return
  //   if (!savedItem.rate || savedItem.rate <= 0) {
  //     toast.error("This saved item has no price. Open the product to add it again.")
  //     return
  //   }
  //   const busyKey = `saved:${savedItem.item_code}`
  //   setBusyId(busyKey)
  //   const previousSaved = saved
  //   const remainingSaved = saved.filter(
  //     (s) => normalizeItemCode(s.item_code) !== normalizeItemCode(savedItem.item_code)
  //   )
  //   try {
  //     const addPromise = addItems([
  //       {
  //         item_code: savedItem.item_code,
  //         qty: savedItem.qty || 1,
  //         rate: savedItem.rate,
  //         uom: savedItem.uom,
  //         warehouse: savedItem.warehouse || user?.defaultWarehouse || "",
  //       },
  //     ])
  //     persistSaved(remainingSaved)
  //     await addPromise
  //     toast.success("Moved to cart")
  //   } catch (e: unknown) {
  //     persistSaved(previousSaved)
  //     toast.error(e instanceof Error ? e.message : "Could not move to cart.")
  //   } finally {
  //     setBusyId(null)
  //   }
  // }
  //
  // const handleRemoveSaved = (savedItem: SavedCartItem) => {
  //   const prev = saved
  //   persistSaved(saved.filter((s) => s.item_code !== savedItem.item_code))
  //   toast.message("Removed from saved items", {
  //     action: {
  //       label: "Undo",
  //       onClick: () => persistSaved(prev),
  //     },
  //   })
  // }

  const handleClearCart = async () => {
    if (!cartItems.length) return
    const snapshot = cartItems.map(toSaved)
    try {
      for (const item of cartItems) {
        await removeItem(item.name)
      }
      toast.message("Cart cleared", {
        action: {
          label: "Undo",
          onClick: () => {
            void addItems(
              snapshot.map((s) => ({
                item_code: s.item_code,
                qty: s.qty,
                rate: s.rate,
                uom: s.uom,
                warehouse: s.warehouse || user?.defaultWarehouse || "",
              }))
            )
          },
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
    if (!cartItems.length) {
      setSubmitError("Your cart is empty. Add items before placing an order.")
      return
    }
    setPlacing(true)
    setSubmitError("")
    try {
      if (orderNote !== (cart?.custom_quotation_detail_notes ?? "")) {
        await updateCart({ custom_quotation_detail_notes: orderNote || "" })
      }
      // TODO(api): persist purchase order number on quotation if field exists
      // Delivery date field removed from UI — API still requires a date.
      await placeOrder({ delivery_date: defaultDeliveryISO() })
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

  if (isLoading) {
    return (
      <div className={plexClass}>
        <div className="cp-inner body">
          <div className="sub">Loading cart…</div>
        </div>
      </div>
    )
  }

  const emptyCart = itemCount === 0
  // const solo = emptyCart && savedVisible.length > 0
  // const fullyEmpty = emptyCart && savedVisible.length === 0
  const fullyEmpty = emptyCart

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
                    <button type="button" className="lk dg clr" onClick={() => void handleClearCart()}>
                      <IconTrash />
                      Clear cart
                    </button>
                  ) : null}
                </div>
              </div>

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
                            return (
                              <article className="cl" key={item.name}>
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
                                    {/* Save for later is disabled for this release.
                                    <button
                                      type="button"
                                      className={`lk${heartingId === item.name ? " hrt-on" : ""}`}
                                      disabled={busyId === item.name || heartingId === item.name}
                                      aria-label="Save for later"
                                      onClick={() => void handleSaveForLater(item)}
                                    >
                                      <IconHeart filled={heartingId === item.name} />
                                      Save for later
                                    </button>
                                    */}
                                    <button
                                      type="button"
                                      className="lk dg"
                                      disabled={busyId === item.name}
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
                                    disabled={busyId === item.name || qty <= 1}
                                    onClick={() => void handleQtyStep(item, qty - 1)}
                                  >
                                    <IconMinus />
                                  </button>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    aria-label="Quantity"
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
                                    disabled={busyId === item.name}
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

                {/* Save for later is disabled for this release.
                {savedVisible.length > 0 ? (
                  <section className="saved" aria-label="Saved for later">
                    <h2>
                      Saved for later <span>{savedVisible.length}</span>
                    </h2>
                    {savedVisible.map((row) => (
                      <div className="sv" key={row.item_code}>
                        <div className="th">
                          <img src={imgSrc(row.image)} alt="" />
                        </div>
                        <div className="nm" title={row.item_name}>
                          {row.item_name}
                        </div>
                        <div className="pr">{formatPrice(row.rate, currency)}</div>
                        <div className="svact">
                          <button
                            type="button"
                            className="btn"
                            disabled={busyId === `saved:${row.item_code}`}
                            aria-busy={busyId === `saved:${row.item_code}`}
                            onClick={() => void handleMoveToCart(row)}
                          >
                            <IconCart />
                            {busyId === `saved:${row.item_code}`
                              ? "Moving…"
                              : "Move to cart"}
                          </button>
                          <button
                            type="button"
                            className="lk dg"
                            aria-label="Remove saved item"
                            onClick={() => handleRemoveSaved(row)}
                          >
                            <IconTrash />
                          </button>
                        </div>
                      </div>
                    ))}
                  </section>
                ) : null}
                */}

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
                          <dd>{formatPrice(gst, currency)}</dd>
                        </div>
                      </dl>
                      <div className="tot">
                        <span>Estimated total</span>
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
                        disabled={placing}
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
                            <b>{formatPrice(row.rate, currency)}</b>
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
                    <small>Estimated total</small>
                    <b>{formatPrice(estimatedTotal, currency)}</b>
                  </div>
                  <button
                    type="button"
                    className="btn pri"
                    disabled={placing}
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
