"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"
import {
  formatOrderDateLong,
  statusLabelForTrack,
  trackReached,
} from "@/features/orders/my-orders-status"
import type { KnownOrderStatus, MyOrder } from "@/features/orders/my-orders-types"
import { STATUS_LIST, TRACK_STEPS } from "@/features/orders/my-orders-types"

const TICK = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
    <path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const XI = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
)

type MyOrdersTrackDialogProps = {
  order: MyOrder | null
  open: boolean
  onClose: () => void
}

export const MyOrdersTrackDialog = ({ order, open, onClose }: MyOrdersTrackDialogProps) => {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [stepClasses, setStepClasses] = useState<Record<number, "done" | "now" | "">>({})

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!open) return
      if (e.key === "Escape") {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key !== "Tab" || !dialogRef.current) return
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    },
    [open, onClose]
  )

  useEffect(() => {
    if (!open) return
    document.addEventListener("keydown", handleKeyDown)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus()
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.body.style.overflow = prev
    }
  }, [open, handleKeyDown])

  useEffect(() => {
    if (!open || !order) {
      setStepClasses({})
      return
    }
    const reached = trackReached(order.status)
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches

    const applyAll = () => {
      const next: Record<number, "done" | "now" | ""> = {}
      for (let i = 0; i < reached; i++) next[i] = "done"
      if (reached < TRACK_STEPS.length) next[reached] = "now"
      setStepClasses(next)
    }

    if (reduceMotion) {
      applyAll()
      return
    }

    const timers: ReturnType<typeof setTimeout>[] = []
    setStepClasses({})
    for (let i = 0; i < reached; i++) {
      timers.push(
        setTimeout(() => {
          setStepClasses((prev) => {
            const next = { ...prev }
            next[i] = "done"
            if (i === reached - 1 && i + 1 < TRACK_STEPS.length) {
              next[i + 1] = "now"
            }
            return next
          })
        }, 300 + i * 650)
      )
    }
    return () => timers.forEach(clearTimeout)
  }, [open, order])

  if (!open || !order) return null

  const stepDate = (index: number): string => {
    if (index === 0) return formatOrderDateLong(order.placedDate)
    // No expected date for statuses the portal has no steps for (e.g. Cancelled).
    if (index === 3 && STATUS_LIST.includes(order.status as KnownOrderStatus)) {
      if (order.status === "Delivered") return formatOrderDateLong(order.expectedOrDeliveredDate)
      return `Expected ${formatOrderDateLong(order.expectedOrDeliveredDate)}`
    }
    return ""
  }

  const note =
    order.status === "Ready to Pick Up" ? (
      <div className="tnote">Your order is invoiced and ready to pick up.</div>
    ) : order.status === "Reviewing" ? (
      <div className="tnote">Your order is placed and waiting to be reviewed.</div>
    ) : null

  return (
    <div className="mo" style={{ fontFamily: "inherit" }}>
    <div
      className="ovl open"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="dlg"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button
          ref={closeRef}
          type="button"
          className="x"
          onClick={onClose}
          aria-label="Close"
        >
          {XI}
        </button>
        <h2 id={titleId}>Track order</h2>
        <div className="sb">
          Order # {order.orderNo} · {statusLabelForTrack(order.status)}
        </div>
        <div className="trk">
          {TRACK_STEPS.map((label, i) => {
            const state = stepClasses[i]
            return (
              <div
                key={label}
                className={`stp${state === "done" ? " done" : ""}${state === "now" ? " now" : ""}`}
                data-i={i}
              >
                <div className="dot">
                  <b>{i + 1}</b>
                  {TICK}
                </div>
                <div>
                  <div className="lb">{label}</div>
                  <div className="dt">{stepDate(i)}</div>
                </div>
              </div>
            )
          })}
        </div>
        {note}
      </div>
    </div>
    </div>
  )
}