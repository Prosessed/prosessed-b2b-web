"use client"

import Link from "next/link"
import { getApiBaseUrl } from "@/lib/api/client"
import { formatPrice } from "@/lib/utils/currency"
import { getThumbnailImageUrl, NO_IMAGE_SRC, resolveLineItemImage } from "@/lib/utils/image-url"
import { getHeadline, hasInvoiceStatus } from "@/features/orders/my-orders-status"
import { formatOrderDateLong } from "@/features/orders/my-orders-status"
import type { MyOrder } from "@/features/orders/my-orders-types"

const MAX_ITEMS = 4

const IconTruck = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M10 17h4M2 9h11v8H2zM13 9h4l3 3v5h-7V9z" strokeLinejoin="round" />
    <circle cx="7" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
  </svg>
)

const IconBag = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M6 6h12l-1 14H7L6 6zM9 6V5a3 3 0 0 1 6 0v1" strokeLinejoin="round" />
  </svg>
)

const IconReturn = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M9 14 4 9l5-5M4 9h11a4 4 0 0 1 0 8h-1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconTick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
    <path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

type MyOrdersCardProps = {
  order: MyOrder
  currency?: string | null
  imageByItemCode?: Record<string, string | string[] | null | undefined> | null
  onTrack: (trigger: HTMLButtonElement | null) => void
  onBuyAgain: () => void
  onViewInvoice: () => void
  invoiceBusy?: boolean
  buyAgainBusy?: boolean
  buyAgainDone?: boolean
}

export const MyOrdersCard = ({
  order,
  currency,
  imageByItemCode = null,
  onTrack,
  onBuyAgain,
  onViewInvoice,
  invoiceBusy = false,
  buyAgainBusy = false,
  buyAgainDone = false,
}: MyOrdersCardProps) => {
  const { title, sub } = getHeadline(order)
  const showInvoice = hasInvoiceStatus(order.status) || order.hasInvoice
  const itemCount = order.items.length > 0 ? order.items.length : (order.itemCount ?? 0)
  const visibleItems = order.items.slice(0, MAX_ITEMS)

  return (
    <article className="oc" data-no={order.orderNo}>
      <div className="och">
        <div className="f">
          <div>
            <small>Order placed</small>
            <div className="v">{formatOrderDateLong(order.placedDate)}</div>
          </div>
          <div>
            <small>Total</small>
            <div className="v">{formatPrice(order.total, currency ?? order.currency)}</div>
          </div>
          <div>
            <small>Items</small>
            <div className="v">
              {itemCount} item{itemCount === 1 ? "" : "s"}
            </div>
          </div>
          <div>
            <small>Ship to</small>
            <div className="v">{order.shipToName}</div>
          </div>
        </div>
        <div className="r">
          <small>Order # {order.orderNo}</small>
          <div className="links">
            <Link className="lk" href={`/orders/${encodeURIComponent(order.orderNo)}`}>
              View order details
            </Link>
            {showInvoice ? (
              <>
                <span className="sep" aria-hidden />
                <button
                  type="button"
                  className="lk"
                  onClick={onViewInvoice}
                  disabled={invoiceBusy}
                  aria-label="View invoice"
                >
                  {invoiceBusy ? "Opening…" : "View invoice"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div className="ocb">
        <div className="ost" data-st={order.status}>
          <h3>
            <i className="sd" aria-hidden />
            {title}
          </h3>
          <p>{sub}</p>
          {visibleItems.length > 0 ? (
            <div className="items">
              {visibleItems.map((item) => {
                const resolved = resolveLineItemImage(
                  {
                    item_code: item.itemCode,
                    image: item.imageUrl,
                    image_url: item.imageUrl,
                  },
                  imageByItemCode
                )
                const src =
                  getThumbnailImageUrl(resolved, getApiBaseUrl()) || NO_IMAGE_SRC
                return (
                  <div className="it" key={item.itemCode}>
                    <div className="th">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" />
                    </div>
                    <div className="nm" title={item.name}>
                      {item.name}
                    </div>
                    <div className="q">Qty: {item.qty}</div>
                  </div>
                )
              })}
            </div>
          ) : null}
          {itemCount > MAX_ITEMS ? (
            <Link className="lk vall" href={`/orders/${encodeURIComponent(order.orderNo)}`}>
              View all products
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
                <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          ) : null}
        </div>
        <div className="oact">
          <button
            type="button"
            className="btn pri"
            onClick={(e) => onTrack(e.currentTarget)}
          >
            <IconTruck />
            Track order
          </button>
          <button
            type="button"
            className={`btn${buyAgainDone ? " done" : ""}`}
            onClick={onBuyAgain}
            disabled={buyAgainBusy || buyAgainDone}
            aria-busy={buyAgainBusy || undefined}
          >
            {buyAgainDone ? (
              <>
                <IconTick />
                Added to cart
              </>
            ) : buyAgainBusy ? (
              <>Adding…</>
            ) : (
              <>
                <IconBag />
                Buy it again
              </>
            )}
          </button>
          {order.status === "Delivered" ? (
            <Link
              className="btn"
              href={`/return-requests?order=${encodeURIComponent(order.orderNo)}`}
            >
              <IconReturn />
              Return items
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  )
}