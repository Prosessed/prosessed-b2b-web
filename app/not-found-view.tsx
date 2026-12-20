"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import "./not-found.css"

const PRODUCTS_HREF = "/products"

const NotFoundArt = () => (
  <svg
    className="art"
    viewBox="0 0 360 230"
    fill="none"
    aria-hidden="true"
  >
    <ellipse cx="180" cy="208" rx="130" ry="10" fill="currentColor" opacity=".10" />
    <text
      x="46"
      y="198"
      textAnchor="middle"
      fontFamily="Inter,sans-serif"
      fontWeight="800"
      fontSize="150"
      fill="currentColor"
    >
      4
    </text>
    <text
      x="314"
      y="198"
      textAnchor="middle"
      fontFamily="Inter,sans-serif"
      fontWeight="800"
      fontSize="150"
      fill="currentColor"
    >
      4
    </text>
    <path
      d="M96 100l22-32h124l22 32v90a8 8 0 0 1-8 8H104a8 8 0 0 1-8-8z"
      fill="var(--marketplace-panel)"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <path d="M96 100h168" stroke="currentColor" strokeWidth="3" />
    <path
      d="M118 68l10 32M242 68l-10 32M180 68v32"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <path
      d="M148 100h64v26a6 6 0 0 1-6 6h-52a6 6 0 0 1-6-6z"
      fill="currentColor"
      opacity=".14"
    />
    <circle cx="152" cy="160" r="5" fill="currentColor" />
    <circle cx="208" cy="160" r="5" fill="currentColor" />
    <path
      d="M158 182c7-8 37-8 44 0"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
  </svg>
)

const BackIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </svg>
)

const GridIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
)

export const NotFoundView = () => {
  const router = useRouter()
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    document.title = "Page not found"
    headingRef.current?.focus({ preventScroll: true })
  }, [])

  const handleGoBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
      return
    }
    router.push(PRODUCTS_HREF)
  }

  return (
    <main className="nf">
      <div className="nfi">
        <NotFoundArt />
        <span className="nfc">ERROR 404</span>
        <h1 ref={headingRef} tabIndex={-1}>
          Page not found
        </h1>
        <p>
          The page you are looking for does not exist or may have been moved.
          Check the address, or head back to continue shopping.
        </p>
        <div className="nfa">
          <button
            type="button"
            className="btn"
            onClick={handleGoBack}
            aria-label="Go back"
          >
            <BackIcon />
            Go back
          </button>
          <Link
            href={PRODUCTS_HREF}
            className="btn pri"
            aria-label="Browse products"
          >
            <GridIcon />
            Browse products
          </Link>
        </div>
      </div>
    </main>
  )
}
