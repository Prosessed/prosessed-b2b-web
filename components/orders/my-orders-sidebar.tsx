"use client"

import type { RefObject } from "react"
import {
  DATE_QUICK_LABELS,
  getQuickRangeFrom,
  passesMyOrderClientFilters,
} from "@/features/orders/my-orders-filters"
import { hasInvoiceStatus } from "@/features/orders/my-orders-status"
import type { MyOrder, MyOrdersFilters, MyOrderStatus } from "@/features/orders/my-orders-types"
import { STATUS_LIST, TOTAL_OPTIONS, statusLabel } from "@/features/orders/my-orders-types"
import { toLocalISODate } from "@/lib/utils/date"

const CHV = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m6 9 6 6 6-6" />
  </svg>
)

const XI = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
)

type MyOrdersSidebarProps = {
  filters: MyOrdersFilters
  sourceOrders: MyOrder[]
  shut: Record<string, boolean>
  sideRef: RefObject<HTMLElement | null>
  onFiltersChange: (next: MyOrdersFilters) => void
  onClearAll: () => void
  onCloseDrawer: () => void
  onToggleGroup: (key: string) => void
}

const countFor = (
  orders: MyOrder[],
  filters: MyOrdersFilters,
  skip: "status" | "total" | "inv",
  predicate: (o: MyOrder) => boolean
): number =>
  orders.filter((o) => passesMyOrderClientFilters(o, filters, skip) && predicate(o)).length

export const MyOrdersSidebar = ({
  filters,
  sourceOrders,
  shut,
  sideRef,
  onFiltersChange,
  onClearAll,
  onCloseDrawer,
  onToggleGroup,
}: MyOrdersSidebarProps) => {
  const quickKeys = ["7", "30", "m", "90"] as const

  const patch = (partial: Partial<MyOrdersFilters>) => {
    onFiltersChange({ ...filters, ...partial, page: 1 })
  }

  const handleQuick = (key: (typeof quickKeys)[number]) => {
    const to = toLocalISODate()
    const from = getQuickRangeFrom(key)
    patch({ quick: key, from, to })
  }

  const handleFrom = (value: string) => {
    patch({ from: value, quick: "" })
  }

  const handleTo = (value: string) => {
    patch({ to: value, quick: "" })
  }

  const toggleStatus = (status: MyOrderStatus, checked: boolean) => {
    const statuses = checked
      ? [...filters.statuses, status]
      : filters.statuses.filter((s) => s !== status)
    patch({ statuses })
  }

  return (
    <aside className="side" aria-label="Filters" ref={sideRef}>
      <div className="sh">
        <b>Filters</b>
        <button type="button" className="clr" onClick={onClearAll}>
          Clear all
        </button>
        <button type="button" className="sx" onClick={onCloseDrawer} aria-label="Close filters">
          {XI}
        </button>
      </div>
      <div className="sbody" data-lenis-prevent>
        <div className={`fg${shut.date ? " shut" : ""}`}>
          <button type="button" className="fgh" onClick={() => onToggleGroup("date")}>
            Order date
            {CHV}
          </button>
          <div className="fgb">
            <div className="dates">
              <div>
                <label htmlFor="mo-from">From</label>
                <input
                  type="date"
                  id="mo-from"
                  value={filters.from}
                  max={filters.to || undefined}
                  onChange={(e) => handleFrom(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="mo-to">To</label>
                <input
                  type="date"
                  id="mo-to"
                  value={filters.to}
                  min={filters.from || undefined}
                  onChange={(e) => handleTo(e.target.value)}
                />
              </div>
            </div>
            <div className="quick">
              {quickKeys.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`pill${filters.quick === key ? " on" : ""}`}
                  onClick={() => handleQuick(key)}
                >
                  {DATE_QUICK_LABELS[key]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`fg${shut.status ? " shut" : ""}`}>
          <button type="button" className="fgh" onClick={() => onToggleGroup("status")}>
            Order status
            {CHV}
          </button>
          <div className="fgb">
            {Array.from(
              new Set([...STATUS_LIST, ...sourceOrders.map((o) => o.status), ...filters.statuses])
            ).map((status) => {
              const on = filters.statuses.includes(status)
              const cnt = countFor(sourceOrders, filters, "status", (o) => o.status === status)
              return (
                <label key={status} className={`opt${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    name="status"
                    checked={on}
                    onChange={(e) => toggleStatus(status, e.target.checked)}
                  />
                  <span className="bn">{statusLabel(status)}</span>
                  <em className="bc">{cnt}</em>
                </label>
              )
            })}
          </div>
        </div>

        <div className={`fg${shut.total ? " shut" : ""}`}>
          <button type="button" className="fgh" onClick={() => onToggleGroup("total")}>
            Order total
            {CHV}
          </button>
          <div className="fgb">
            {TOTAL_OPTIONS.map(([value, label]) => {
              const on = filters.total === value
              return (
                <label key={value} className={`opt${on ? " on" : ""}`}>
                  <input
                    type="radio"
                    name="total"
                    checked={on}
                    onChange={() => patch({ total: value })}
                  />
                  <span className="bn">{label}</span>
                </label>
              )
            })}
          </div>
        </div>

        <div className={`fg${shut.inv ? " shut" : ""}`}>
          <button type="button" className="fgh" onClick={() => onToggleGroup("inv")}>
            Invoice
            {CHV}
          </button>
          <div className="fgb">
            <label className={`opt${filters.inv ? " on" : ""}`}>
              <input
                type="checkbox"
                name="inv"
                checked={filters.inv}
                onChange={(e) => patch({ inv: e.target.checked })}
              />
              <span className="bn">Invoice available</span>
              <em className="bc">
                {countFor(sourceOrders, filters, "inv", (o) => hasInvoiceStatus(o.status) || o.hasInvoice)}
              </em>
            </label>
          </div>
        </div>
      </div>
    </aside>
  )
}