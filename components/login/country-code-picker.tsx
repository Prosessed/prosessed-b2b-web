"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react"
import { createPortal } from "react-dom"
import { Search } from "lucide-react"
import type { CountryDialCode } from "@/lib/constants/countries"
import { COUNTRY_DIAL_CODES } from "@/lib/constants/countries"
import { cn } from "@/lib/utils"
import { CountryFlag } from "@/components/login/country-flag"
import { loginFieldClass, loginFieldInputClass } from "@/components/login/login-tokens"

type CountryCodePickerProps = {
  open: boolean
  selected: CountryDialCode
  onClose: (refocus?: boolean) => void
  onSelect: (country: CountryDialCode) => void
  anchorRef: RefObject<HTMLElement | null>
}

type PanelPosition = {
  top: number
  left: number
  width: number
  maxHeight: number
  placement: "above" | "below"
}

const useIsCompact = () => {
  const [isCompact, setIsCompact] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)")
    const handleChange = () => setIsCompact(mq.matches)
    handleChange()
    mq.addEventListener("change", handleChange)
    return () => mq.removeEventListener("change", handleChange)
  }, [])

  return isCompact
}

const computeDesktopPosition = (anchor: HTMLElement): PanelPosition => {
  const rect = anchor.getBoundingClientRect()
  const gap = 8
  const gutter = 12
  const spaceBelow = window.innerHeight - rect.bottom - gap - gutter
  const spaceAbove = rect.top - gap - gutter
  const openAbove = spaceBelow < 240 && spaceAbove > spaceBelow
  const available = openAbove ? spaceAbove : spaceBelow
  const maxHeight = Math.max(200, Math.min(380, available))

  return {
    left: rect.left,
    width: rect.width,
    maxHeight,
    placement: openAbove ? "above" : "below",
    top: openAbove ? Math.max(gutter, rect.top - gap - maxHeight) : rect.bottom + gap,
  }
}

export const CountryCodePicker = ({
  open,
  selected,
  onClose,
  onSelect,
  anchorRef,
}: CountryCodePickerProps) => {
  const isCompact = useIsCompact()
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(-1)
  const [mounted, setMounted] = useState(false)
  const [position, setPosition] = useState<PanelPosition | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return COUNTRY_DIAL_CODES
    return COUNTRY_DIAL_CODES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.iso2.toLowerCase() === q
    )
  }, [query])

  useEffect(() => {
    setMounted(true)
  }, [])

  // Lock page scroll while open so overscroll cannot move the page / flip the panel.
  useEffect(() => {
    if (!open) return

    const { body, documentElement } = document
    const previousBodyOverflow = body.style.overflow
    const previousHtmlOverflow = documentElement.style.overflow
    const previousBodyPaddingRight = body.style.paddingRight
    const scrollbarGap = window.innerWidth - documentElement.clientWidth

    body.style.overflow = "hidden"
    documentElement.style.overflow = "hidden"
    if (scrollbarGap > 0) {
      body.style.paddingRight = `${scrollbarGap}px`
    }

    return () => {
      body.style.overflow = previousBodyOverflow
      documentElement.style.overflow = previousHtmlOverflow
      body.style.paddingRight = previousBodyPaddingRight
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || isCompact) {
      setPosition(null)
      return
    }

    const anchor = anchorRef.current
    if (!anchor) return

    // Position once when opened / on resize only — never on scroll (page is locked).
    setPosition(computeDesktopPosition(anchor))

    const handleResize = () => {
      if (!anchorRef.current) return
      setPosition(computeDesktopPosition(anchorRef.current))
    }

    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [open, isCompact, anchorRef])

  useEffect(() => {
    if (!open) return
    setQuery("")
    setActiveIndex(-1)
    const t = window.setTimeout(() => searchRef.current?.focus(), 50)
    return () => window.clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (sheetRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      onClose(false)
    }

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose(true)
      }
    }

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleDocumentKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleDocumentKeyDown)
    }
  }, [open, onClose, anchorRef])

  // Non-passive wheel listener so we can block scroll-chaining at list edges.
  useEffect(() => {
    if (!open) return
    const el = listRef.current
    if (!el) return

    const handleWheel = (event: WheelEvent) => {
      const atTop = el.scrollTop <= 0
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
      if ((event.deltaY < 0 && atTop) || (event.deltaY > 0 && atBottom)) {
        event.preventDefault()
      }
      event.stopPropagation()
    }

    el.addEventListener("wheel", handleWheel, { passive: false })
    return () => el.removeEventListener("wheel", handleWheel)
  }, [open, filtered.length])

  if (!open || !mounted) return null

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((prev) => Math.min(prev + 1, filtered.length - 1))
      return
    }
    if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((prev) => Math.max(prev - 1, 0))
      return
    }
    if (e.key === "Enter") {
      e.preventDefault()
      const country = filtered[Math.max(activeIndex, 0)]
      if (country) onSelect(country)
      return
    }
    if (e.key === "Escape") {
      e.preventDefault()
      onClose(true)
    }
  }

  const sheet = (
    <div
      ref={sheetRef}
      data-cc-sheet
      role="dialog"
      aria-label="Country code"
      className={cn(
        "z-[80] flex flex-col overflow-hidden border border-[#DDE2E8] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.18)]",
        "dark:border-[#2C3630] dark:bg-[#171D19] dark:shadow-[0_20px_50px_rgba(0,0,0,0.55)]",
        isCompact
          ? "fixed inset-x-0 bottom-0 max-h-[80vh] rounded-t-[26px] border-0 pt-3.5 pb-[calc(12px+env(safe-area-inset-bottom,0px))]"
          : "fixed rounded-[18px]"
      )}
      style={
        isCompact || !position
          ? undefined
          : {
              top: position.top,
              left: position.left,
              width: position.width,
              height: position.maxHeight,
              maxHeight: position.maxHeight,
            }
      }
    >
      {isCompact && (
        <div
          className="mx-auto mb-3.5 h-1.5 w-11 shrink-0 rounded-[3px] bg-[#DDE2E8] dark:bg-[#3A4540]"
          aria-hidden
        />
      )}

      <div className={cn("shrink-0", isCompact ? "px-3.5" : "px-3.5 pt-3.5")}>
        <h3 className="mx-2 mb-3 mt-1 text-xl font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
          Country code
        </h3>
        <div className={cn(loginFieldClass({ focused: false }), "mb-2")}>
          <Search className="h-5 w-5 shrink-0 text-[#5B6675] dark:text-[#9AA3AF]" aria-hidden />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(-1)
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search"
            autoComplete="off"
            aria-controls="cc-list"
            className={loginFieldInputClass}
          />
        </div>
      </div>

      <ul
        ref={listRef}
        id="cc-list"
        role="listbox"
        data-lenis-prevent
        className={cn(
          "m-0 min-h-0 flex-1 list-none overflow-y-auto overscroll-contain px-2 pb-3",
          isCompact && "max-h-[55vh]"
        )}
      >
        {filtered.length === 0 ? (
          <li className="px-3 py-4 text-[#5B6675] dark:text-[#9AA3AF]">
            No countries match “{query}”
          </li>
        ) : (
          filtered.map((country, index) => {
            const isSelected = country.iso2 === selected.iso2
            const isActive = index === activeIndex
            return (
              <li key={country.iso2} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-center gap-3.5 rounded-xl px-3 py-3 text-left text-[17px] text-[#1A2330] dark:text-[#F2F5F2]",
                    "hover:bg-[#F4F6F8] dark:hover:bg-[#222A25]",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
                    isActive && "bg-[#F4F6F8] dark:bg-[#222A25]",
                    isSelected &&
                      "bg-[#E3EFE5] font-semibold text-[#075A0E] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
                  )}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => onSelect(country)}
                >
                  <CountryFlag
                    iso2={country.iso2}
                    name={country.name}
                    fallbackColor={country.color}
                  />
                  <span className="min-w-0 flex-1 truncate">{country.name}</span>
                  <span className="text-[#5B6675] dark:text-[#9AA3AF]">{country.dialCode}</span>
                </button>
              </li>
            )
          })
        )}
      </ul>
    </div>
  )

  return createPortal(
    <>
      {isCompact && (
        <button
          type="button"
          aria-label="Close country code picker"
          className="fixed inset-0 z-[70] bg-black/35"
          onClick={() => onClose(true)}
        />
      )}
      {sheet}
    </>,
    document.body
  )
}
