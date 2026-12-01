"use client"

import {
  createCart,
  createSalesOrderFromCart,
  getCart,
  getFullCart,
  modifyCart,
  submitCart,
  type CartItem,
  type GetCartResponse,
  type GetFullCartResponse,
  type CreateSalesOrderFromCartParams,
  type SubmitCartParams,
} from "@/lib/api/cart"
import { useAuth } from "@/lib/auth/context"
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import useSWR, { useSWRConfig } from "swr"
import { findCartLineByItemCode } from "@/lib/cart/utils"

interface CartContextType {
  /** Full cart when on cart page or sidebar (get_full_cart); otherwise get_cart_v2. */
  cart: GetFullCartResponse["cart"] | null
  isLoading: boolean
  isValidating: boolean
  error: Error | null
  /** Set true on cart page and when sidebar is open so fetcher uses get_full_cart. */
  setUseFullCart: (use: boolean) => void
  addItem: (item: CartItem) => Promise<void>
  updateItem: (itemId: string, updates: Partial<CartItem>) => Promise<void>
  removeItem: (itemId: string) => Promise<void>
  updateCart: (updates: Record<string, any>) => Promise<void>
  refreshCart: () => Promise<void>
  submitQuotation: (params?: { signature_base64?: string; order_quote_logic?: SubmitCartParams["order_quote_logic"] }) => Promise<void>
  placeOrder: (params: Omit<CreateSalesOrderFromCartParams, "quotation_id">) => Promise<void>
  clearCart: () => void
}

const CartContext = createContext<CartContextType | undefined>(undefined)

/** Empty quotations are unusable for modify_cart — treat them as no cart. */
const normalizeCart = (
  cart: GetFullCartResponse["cart"] | null | undefined
): GetFullCartResponse["cart"] | null => {
  if (!cart?.name) return null
  if (!Array.isArray(cart.items) || cart.items.length === 0) return null
  return cart
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [quotationId, setQuotationId] = useState<string | null>(null)
  const [useFullCart, setUseFullCart] = useState(false)
  const prevCartNameRef = useRef<string | null>(null)

  // `quotationId`/`data.cart` (React state) only reflect reality once a render has
  // committed. Two "Add" taps on different product cards fire independent addItem()
  // calls before either commit lands — both would see an empty cart and both call
  // createCart(), creating two separate quotations (one item silently orphaned).
  // These refs are updated synchronously at the source of truth, and every mutation
  // is funneled through `enqueue` so calls run one at a time, each reading the
  // previous call's outcome instead of a stale closure.
  const quotationIdRef = useRef<string | null>(null)
  const cartRef = useRef<GetFullCartResponse["cart"] | null>(null)
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve())

  const setQuotationIdSynced = useCallback((id: string | null) => {
    quotationIdRef.current = id
    setQuotationId(id)
  }, [])

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = mutationQueueRef.current.then(task, task)
    mutationQueueRef.current = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }, [])

  const { mutate: globalMutate } = useSWRConfig()

  const { data, error, isLoading, isValidating, mutate } = useSWR<{
    cart: GetFullCartResponse["cart"] | null
  }>(
    user ? ["cart", user.customerId, quotationId, useFullCart] : null,
    async () => {
      if (!user) return { cart: null }

      try {
        if (useFullCart) {
          const response = (await getFullCart(
            quotationId || undefined,
            user.customerId,
            user
          )) as GetFullCartResponse & { message?: { cart?: GetFullCartResponse["cart"] } }
          const cartData = response?.message?.cart ?? response?.cart ?? null
          return { cart: normalizeCart(cartData) }
        }

        const response = (await getCart(
          quotationId || undefined,
          user.customerId,
          user
        )) as GetCartResponse & { message?: { cart?: GetCartResponse["cart"] } }
        const cartData = response?.message?.cart ?? response?.cart ?? null
        return {
          cart: normalizeCart(cartData as GetFullCartResponse["cart"] | null),
        }
      } catch (err) {
        console.error("[Cart Context] Failed to fetch cart:", err)
        return { cart: null }
      }
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 2000,
    }
  )

  // Sync quotationId from fetched cart when we get a definite cart name.
  // Never set quotationId to null here (handled by clearCart/submitQuotation)
  // to avoid a loop: key includes quotationId, so setting null refetches and can
  // briefly yield no cart, which would set null again.
  useEffect(() => {
    const cartName = data?.cart?.name ?? null
    if (cartName && cartName !== prevCartNameRef.current) {
      prevCartNameRef.current = cartName
      setQuotationIdSynced(cartName)
    } else {
      prevCartNameRef.current = cartName
    }
  }, [data?.cart?.name, setQuotationIdSynced])

  // Keep cartRef current for any update that lands outside our own mutate() calls
  // below (e.g. the initial SWR fetch, or a key-change refetch).
  useEffect(() => {
    cartRef.current = data?.cart ?? null
  }, [data?.cart])

  /**
   * After place-order / submit-quote / clear, SWR may still hold older cart keys
   * (different quotationId × useFullCart). Null only the active key, then flip
   * quotationId to null, and the UI rebinds to a stale cached cart until refresh.
   * Wipe every cart cache entry for this customer, then revalidate the empty key.
   */
  const resetCartCaches = useCallback(async () => {
    const customerId = user?.customerId
    prevCartNameRef.current = null
    setQuotationIdSynced(null)
    cartRef.current = null

    if (!customerId) {
      await mutate({ cart: null }, false)
      return
    }

    await globalMutate(
      (key) =>
        Array.isArray(key) &&
        key[0] === "cart" &&
        key[1] === customerId,
      { cart: null },
      { revalidate: false }
    )

    await globalMutate(
      ["cart", customerId, null, useFullCart],
      async () => {
        try {
          if (useFullCart) {
            const res = (await getFullCart(undefined, customerId, user)) as GetFullCartResponse & {
              message?: { cart?: GetFullCartResponse["cart"] }
            }
            return { cart: normalizeCart(res?.message?.cart ?? res?.cart ?? null) }
          }
          const res = (await getCart(undefined, customerId, user)) as GetCartResponse & {
            message?: { cart?: GetCartResponse["cart"] }
          }
          return {
            cart: normalizeCart(
              (res?.message?.cart ?? res?.cart ?? null) as GetFullCartResponse["cart"] | null
            ),
          }
        } catch (err) {
          console.error("[Cart Context] Post-reset cart fetch failed:", err)
          return { cart: null }
        }
      },
      { revalidate: false }
    )
  }, [user, useFullCart, globalMutate, mutate, setQuotationIdSynced])

  const refreshCart = useCallback(async () => {
    await mutate()
  }, [mutate])

  const fetchCartSnapshot = useCallback(
    async (qId: string | null | undefined, full: boolean) => {
      if (!user) return { cart: null as GetFullCartResponse["cart"] | null }
      try {
        if (full) {
          const res = (await getFullCart(
            qId || undefined,
            user.customerId,
            user
          )) as GetFullCartResponse & {
            message?: { cart?: GetFullCartResponse["cart"] }
          }
          return { cart: normalizeCart(res?.message?.cart ?? res?.cart ?? null) }
        }
        const res = (await getCart(
          qId || undefined,
          user.customerId,
          user
        )) as GetCartResponse & {
          message?: { cart?: GetCartResponse["cart"] }
        }
        return {
          cart: normalizeCart(
            (res?.message?.cart ?? res?.cart ?? null) as GetFullCartResponse["cart"] | null
          ),
        }
      } catch (err) {
        console.error("[Cart Context] Cart fetch failed:", err)
        return { cart: cartRef.current }
      }
    },
    [user]
  )

  /**
   * After add/remove/update: write fresh cart into BOTH useFullCart caches.
   * The drawer toggles that flag and swaps the SWR key; updating only the active
   * key left a stale sibling cache (empty/full mismatch) that broke the next add.
   */
  const revalidateAfterModify = useCallback(async () => {
    if (!user) return
    const qId = quotationIdRef.current || cartRef.current?.name || null
    const customerId = user.customerId

    const [summary, full] = await Promise.all([
      fetchCartSnapshot(qId, false),
      fetchCartSnapshot(qId, true),
    ])

    const best =
      (full.cart?.items?.length ?? 0) > 0 ? full : summary

    await Promise.all([
      globalMutate(["cart", customerId, qId, false], summary, { revalidate: false }),
      globalMutate(["cart", customerId, qId, true], full, { revalidate: false }),
    ])

    cartRef.current = best.cart ?? null
  }, [user, fetchCartSnapshot, globalMutate])

  /** Drop a locally empty quotation so the next Add creates a fresh cart. */
  const clearEmptyQuotationState = useCallback(async () => {
    const customerId = user?.customerId
    const staleId = quotationIdRef.current
    prevCartNameRef.current = null
    setQuotationIdSynced(null)
    cartRef.current = null

    if (!customerId) {
      await mutate({ cart: null }, false)
      return
    }

    await globalMutate(
      (key) =>
        Array.isArray(key) &&
        key[0] === "cart" &&
        key[1] === customerId &&
        (key[2] === staleId || key[2] == null),
      { cart: null },
      { revalidate: false }
    )
  }, [user?.customerId, globalMutate, mutate, setQuotationIdSynced])

  const addItem = useCallback(
    async (item: CartItem) => {
      if (!user) throw new Error("User not authenticated")

      if (!item.rate || item.rate <= 0) {
        throw new Error(
          `Invalid rate for item ${item.item_code}. Rate must be greater than 0.`
        )
      }

      const validatedItem: CartItem = {
        ...item,
        qty: item.qty || 1,
        uom: item.uom || "Units",
        warehouse: item.warehouse || user.defaultWarehouse,
      }

      return enqueue(async () => {
        // Read live state at the moment this call actually runs (after any
        // earlier queued mutation has finished), not at the moment it was
        // requested — otherwise two rapid "Add" taps race on cart creation.
        let currentQuotationId = quotationIdRef.current || cartRef.current?.name || null
        const liveItems = cartRef.current?.items ?? []
        const existingLine = findCartLineByItemCode(
          liveItems,
          validatedItem.item_code
        )

        try {
          // Empty quotation after removing the last line: modify_cart often
          // no-ops/errors. Clear and createCart instead of reusing the shell.
          if (currentQuotationId && liveItems.length === 0) {
            await clearEmptyQuotationState()
            currentQuotationId = null
          }

          if (!currentQuotationId) {
            const response = await createCart({ items: [validatedItem] }, user)
            const wrapped = response as typeof response & {
              message?: { quotation_id?: { name?: string } }
            }
            const quotationIdValue =
              response.quotation_id?.name ??
              wrapped.message?.quotation_id?.name

            if (quotationIdValue) {
              setQuotationIdSynced(quotationIdValue)
            }

            await revalidateAfterModify()
          } else if (existingLine) {
            // Same item already in cart — set qty (do not add a duplicate line)
            await modifyCart(
              {
                quotation_id: currentQuotationId,
                update_item: {
                  item_id: existingLine.name,
                  qty: validatedItem.qty,
                  rate: validatedItem.rate,
                  uom: validatedItem.uom,
                  warehouse: validatedItem.warehouse,
                  ...(validatedItem.custom_quotation_item_details != null && {
                    custom_quotation_item_details:
                      validatedItem.custom_quotation_item_details,
                  }),
                },
              },
              user
            )
            await revalidateAfterModify()
          } else {
            try {
              await modifyCart(
                { quotation_id: currentQuotationId, add_item: validatedItem },
                user
              )
              await revalidateAfterModify()
            } catch (modifyErr) {
              // Stale/cancelled quotation — recover by opening a new cart.
              console.warn(
                "[Cart Context] modifyCart add failed; creating a new cart:",
                modifyErr
              )
              await clearEmptyQuotationState()
              const response = await createCart({ items: [validatedItem] }, user)
              const wrapped = response as typeof response & {
                message?: { quotation_id?: { name?: string } }
              }
              const quotationIdValue =
                response.quotation_id?.name ??
                wrapped.message?.quotation_id?.name
              if (quotationIdValue) {
                setQuotationIdSynced(quotationIdValue)
              }
              await revalidateAfterModify()
            }
          }
        } catch (err) {
          console.error("[Cart Context] Failed to add item:", err)
          await revalidateAfterModify()
          throw err
        }
      })
    },
    [
      user,
      enqueue,
      setQuotationIdSynced,
      revalidateAfterModify,
      clearEmptyQuotationState,
    ]
  )

  const updateItem = useCallback(
    async (itemId: string, updates: Partial<CartItem>) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        try {
          const currentCart = cartRef.current
          if (currentCart?.items) {
            const optimisticItems = currentCart.items.map((it) =>
              it.name === itemId
                ? {
                    ...it,
                    ...updates,
                    amount:
                      (updates.qty ?? it.qty) * (it.rate || 0),
                  }
                : it
            )
            const optimisticCart = { ...currentCart, items: optimisticItems }
            cartRef.current = optimisticCart
            await Promise.all([
              globalMutate(
                ["cart", user.customerId, currentQuotationId, false],
                { cart: optimisticCart },
                { revalidate: false }
              ),
              globalMutate(
                ["cart", user.customerId, currentQuotationId, true],
                { cart: optimisticCart },
                { revalidate: false }
              ),
            ])
          }

          await modifyCart(
            {
              quotation_id: currentQuotationId,
              update_item: { item_id: itemId, ...updates },
            },
            user
          )

          await revalidateAfterModify()
        } catch (err) {
          console.error("Failed to update item:", err)
          await revalidateAfterModify()
          throw err
        }
      })
    },
    [enqueue, revalidateAfterModify, user, globalMutate]
  )

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        try {
          const currentCart = cartRef.current
          if (currentCart?.items) {
            const optimisticCart = {
              ...currentCart,
              items: currentCart.items.filter((it) => it.name !== itemId),
            }
            cartRef.current = optimisticCart
            // Keep both drawer/summary caches in sync during optimistic update.
            await Promise.all([
              globalMutate(
                ["cart", user.customerId, currentQuotationId, false],
                { cart: optimisticCart },
                { revalidate: false }
              ),
              globalMutate(
                ["cart", user.customerId, currentQuotationId, true],
                { cart: optimisticCart },
                { revalidate: false }
              ),
            ])
          }

          await modifyCart(
            {
              quotation_id: currentQuotationId,
              delete_item: { item_id: itemId },
            },
            user
          )

          await revalidateAfterModify()

          // Last line removed → drop the empty quotation id so the next Add
          // calls createCart (modify on an empty shell is what broke re-add).
          if ((cartRef.current?.items?.length ?? 0) === 0) {
            await clearEmptyQuotationState()
          }
        } catch (err) {
          console.error("Failed to remove item:", err)
          await revalidateAfterModify()
          throw err
        }
      })
    },
    [
      enqueue,
      revalidateAfterModify,
      clearEmptyQuotationState,
      user,
      globalMutate,
    ]
  )

  const updateCart = useCallback(
    async (updates: Record<string, any>) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        await modifyCart(
          { quotation_id: currentQuotationId, update_parent: updates },
          user
        )

        await revalidateAfterModify()
      })
    },
    [enqueue, revalidateAfterModify, user]
  )

  const submitQuotation = useCallback(
    async (params?: { signature_base64?: string; order_quote_logic?: SubmitCartParams["order_quote_logic"] }) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        const itemCount = cartRef.current?.items?.length ?? 0
        if (itemCount === 0) {
          throw new Error("Your cart is empty. Add items before submitting.")
        }

        try {
          await submitCart(
            {
              quotation_id: currentQuotationId,
              signature_base64: params?.signature_base64,
              order_quote_logic: params?.order_quote_logic,
            },
            user
          )

          await resetCartCaches()
        } catch (error) {
          console.error("[Cart Context] Failed to submit quotation:", error)
          throw error
        }
      })
    },
    [enqueue, resetCartCaches, user]
  )

  const placeOrder = useCallback(
    async (params: Omit<CreateSalesOrderFromCartParams, "quotation_id">) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        const itemCount = cartRef.current?.items?.length ?? 0
        if (itemCount === 0) {
          throw new Error("Your cart is empty. Add items before placing an order.")
        }

        try {
          await createSalesOrderFromCart(
            {
              quotation_id: currentQuotationId,
              latitude: params.latitude,
              longitude: params.longitude,
              delivery_date: params.delivery_date,
              custom_order_source: params.custom_order_source,
            },
            user
          )

          await resetCartCaches()
        } catch (error) {
          console.error("[Cart Context] Failed to place order:", error)
          throw error
        }
      })
    },
    [enqueue, resetCartCaches, user]
  )

  const clearCart = useCallback(() => {
    void resetCartCaches()
  }, [resetCartCaches])

  const contextValue = useMemo(
    () => ({
      cart: data?.cart || null,
      isLoading,
      isValidating,
      error: error as Error | null,
      setUseFullCart,
      addItem,
      updateItem,
      removeItem,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
    }),
    [
      data?.cart,
      isLoading,
      isValidating,
      error,
      addItem,
      updateItem,
      removeItem,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
    ]
  )

  return (
    <CartContext.Provider value={contextValue}>
      {children}
    </CartContext.Provider>
  )
}

export function useCartContext() {
  const context = useContext(CartContext)
  if (!context) {
    throw new Error("useCartContext must be used within a CartProvider")
  }
  return context
}
