"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Moon, Sun } from "lucide-react"
import { HowItWorksDialog } from "@/components/login/how-it-works-dialog"
import { PortalWordmark } from "@/components/portal-wordmark"
import { useBrandOptional } from "@/components/brand-provider"
import {
  applyThemeToDocument,
  persistTheme,
  readStoredTheme,
  type ThemeMode,
} from "@/lib/theme/constants"

export const GuestLoginHeader = () => {
  const pathname = usePathname()
  const brand = useBrandOptional()
  // Only white-label tenants ship their own logo; the rest keep the portal name.
  const portalName = brand?.branding.logoUrl ? brand.branding.productName : "B2B Portal"
  const isSignup = pathname.startsWith("/signup")
  const accountLabel = isSignup ? "Sign in" : "Request an account"
  const accountHref = isSignup ? "/login" : "/signup"
  const [isDark, setIsDark] = useState(false)
  const [howOpen, setHowOpen] = useState(false)

  useEffect(() => {
    const stored = readStoredTheme()
    if (stored) {
      applyThemeToDocument(stored)
      setIsDark(stored === "dark")
      return
    }
    setIsDark(document.documentElement.classList.contains("dark"))
  }, [])

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = isDark ? "light" : "dark"
    setIsDark(nextTheme === "dark")
    applyThemeToDocument(nextTheme)
    persistTheme(nextTheme)
  }

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card">
      <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:gap-4 sm:px-12 sm:py-3.5 max-[640px]:gap-1.5 max-[640px]:px-4 max-[640px]:py-3">
        <Link
          href="/"
          aria-label={portalName}
          className="flex min-h-11 min-w-0 items-center text-foreground"
        >
          <PortalWordmark name={portalName} showRestOnMobile />
        </Link>

        <div className="flex flex-wrap items-center gap-3 max-[640px]:gap-1.5">
          <HowItWorksDialog
            open={howOpen}
            onOpenChange={setHowOpen}
            trigger={
              <button
                type="button"
                className="min-h-11 px-3 text-sm font-medium text-foreground hover:text-primary max-[640px]:px-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                How it works
              </button>
            }
          />
          <Link
            href="/contact"
            className="hidden min-h-11 items-center px-3 text-sm font-medium text-foreground hover:text-primary min-[641px]:inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Contact support
          </Link>
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] border border-border bg-transparent text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {isDark ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
          </button>
          <Link
            href={accountHref}
            className="inline-flex min-h-11 items-center rounded-[10px] bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90 max-[640px]:px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {accountLabel}
          </Link>
        </div>
      </div>
    </header>
  )
}
