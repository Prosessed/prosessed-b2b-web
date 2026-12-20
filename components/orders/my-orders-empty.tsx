import Link from "next/link"

type MyOrdersEmptyProps = {
  variant: "account" | "filters"
  searchQuery?: string
  onClearFilters?: () => void
}

export const MyOrdersEmpty = ({ variant, searchQuery = "", onClearFilters }: MyOrdersEmptyProps) => {
  if (variant === "account") {
    return (
      <div className="empty2" role="status" aria-live="polite">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="empty2-art"
          src="/illustrations/no-products-box.svg"
          alt=""
          width={200}
          height={160}
        />
        <h2>No orders yet</h2>
        <p>
          Once you place an order it will appear here, so you can track it, download invoices and
          order again.
        </p>
        <Link className="btn pri" href="/products">
          Start shopping
        </Link>
      </div>
    )
  }

  const trimmed = searchQuery.trim()
  return (
    <div className="empty2 empty2-filters" role="status" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="empty2-art"
        src={
          trimmed
            ? "/illustrations/no-products-search.svg"
            : "/illustrations/no-products-box.svg"
        }
        alt=""
        width={200}
        height={160}
      />
      <h2>No orders found</h2>
      <p>
        {trimmed
          ? `Nothing matches “${trimmed}”. Try another item name or order number, or clear your filters.`
          : "No orders match these filters. Try adjusting them, or clear all to see your orders again."}
      </p>
      <button type="button" className="btn pri" onClick={onClearFilters}>
        Clear all filters
      </button>
    </div>
  )
}
