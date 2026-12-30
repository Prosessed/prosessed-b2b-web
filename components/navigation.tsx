"use client"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useDebounce } from "@/hooks/use-debounce"
import { getApiBaseUrl } from "@/lib/api/client"
import {
  resolveCreditWidgetState,
  useAccountStatus,
} from "@/lib/api/account-status"
import {
  formatOrderByLine,
  useCustomerOrderSummary,
} from "@/lib/api/customer-summary"
import { useBannersAndDeals, useSearch } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { cn } from "@/lib/utils"
import { formatPrice } from "@/lib/utils/currency"
import { toPlainText } from "@/lib/utils/html"
import { scrollBelowSiteHeader } from "@/lib/utils/scroll-below-header"
import { SEARCH_MIN_CHARS } from "@/lib/search/constants"
import { searchPanelState } from "@/lib/search/panel-state"
import { resolveHeaderVariant } from "@/lib/navigation/header-variant"
import {
  clearRecentSearches,
  readRecentSearches,
  rememberRecentSearch,
} from "@/lib/search/recent-searches"
import {
  getFirstImageUrl,
  getThumbnailImageUrl,
  NO_IMAGE_SRC,
} from "@/lib/utils/image-url"
import { getPriceDisplay } from "@/lib/utils/pricing"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowRight, LayoutGrid, Menu, Moon, Package, Search, ShoppingCart, Sun, Tag, User, X } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { SearchOpenPanel } from "@/components/search-open-panel"
import { AnnouncementPopup } from "@/components/announcement-popup"
import { PortalWordmark } from "@/components/portal-wordmark"
import { TransparentLogo } from "@/components/transparent-logo"
import { GuestLoginHeader } from "@/components/login/guest-login-header"
import { TenantLogo } from "@/components/tenant-logo"
import { useBrandOptional } from "@/components/brand-provider"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  applyThemeToDocument,
  persistTheme,
  readStoredTheme,
  type ThemeMode,
} from "@/lib/theme/constants"

const NAV_LINKS = [
  { href: "/", label: "Home", home: true },
  { href: "/#categories", label: "Categories", categories: true },
  { href: "/products?off=1", label: "Offers" },
  { href: "/products?top=1", label: "Best Sellers" },
  { href: "/orders", label: "My Orders" },
] as const

export function Navigation() {
  const { user, logout, isAuthenticated, isLoading: authLoading } = useAuth()
  const { cart } = useCartContext()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isDark, setIsDark] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const cartCount = cart?.items?.length || 0
  const [searchTerm, setSearchTerm] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [recentSearches, setRecentSearches] = useState<string[]>([])
  const searchBoxRef = useRef<HTMLDivElement>(null)
  const debouncedSearch = useDebounce(searchTerm, 400)
  const {
    data: searchResults,
    isValidating: isSearching,
    error: searchError,
    mutate: retrySearch,
  } = useSearch(debouncedSearch)
  // Results are stale until the debounce catches up with what is typed.
  const isSearchPending = isSearching || debouncedSearch.trim() !== searchTerm.trim()
  const { data: bannersData, isLoading: bannersLoading } = useBannersAndDeals()
  const { data: orderSummary } = useCustomerOrderSummary()
  const { data: accountStatus, isLoading: accountStatusLoading } = useAccountStatus()
  const brand = useBrandOptional()

  const handleHomeNavClick = (e: React.MouseEvent) => {
    if (pathname !== "/") return
    e.preventDefault()
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const handleCategoriesNavClick = (e: React.MouseEvent) => {
    if (pathname !== "/") return
    e.preventDefault()
    window.history.replaceState(null, "", "/#categories")
    if (scrollBelowSiteHeader("categories")) return
    router.push("/#categories")
  }

  const handleNavClick = (item: (typeof NAV_LINKS)[number], e: React.MouseEvent) => {
    if ("home" in item) {
      handleHomeNavClick(e)
      return
    }
    if ("categories" in item) handleCategoriesNavClick(e)
  }

  const loginKey = user
    ? { email: user.email, customerId: user.customerId, companyUrl: user.companyUrl }
    : null

  const rememberSearch = (term: string) => {
    if (!loginKey || typeof window === "undefined") return
    setRecentSearches(rememberRecentSearch(window.localStorage, loginKey, term))
  }

  const closeSearchPanel = () => {
    setSearchOpen(false)
  }

  const handleSearchSubmit = () => {
    const term = searchTerm.trim()
    if (term.length < SEARCH_MIN_CHARS) return
    rememberSearch(term)
    setSearchTerm(term)
    router.push(`/products?search=${encodeURIComponent(term)}`)
    closeSearchPanel()
  }

  const handlePickRecent = (term: string) => {
    rememberSearch(term)
    setSearchTerm(term)
    router.push(`/products?search=${encodeURIComponent(term)}`)
    closeSearchPanel()
  }

  const handleClearRecent = () => {
    if (!loginKey || typeof window === "undefined") return
    clearRecentSearches(window.localStorage, loginKey)
    setRecentSearches([])
  }

  useEffect(() => {
    if (!user || typeof window === "undefined") {
      setRecentSearches([])
      return
    }
    setRecentSearches(
      readRecentSearches(window.localStorage, {
        email: user.email,
        customerId: user.customerId,
        companyUrl: user.companyUrl,
      })
    )
  }, [user])

  useEffect(() => {
    if (!searchOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (searchBoxRef.current?.contains(target)) return
      setSearchOpen(false)
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => document.removeEventListener("pointerdown", handlePointerDown)
  }, [searchOpen])

  const urlSearch = (searchParams.get("search") || searchParams.get("q") || "").trim()

  const clearHeaderSearch = () => {
    setSearchTerm("")
    if (!pathname.startsWith("/products") || !urlSearch) return
    const next = new URLSearchParams(searchParams.toString())
    next.delete("search")
    next.delete("q")
    const qs = next.toString()
    router.replace(qs ? `/products?${qs}` : "/products", { scroll: false })
  }

  useEffect(() => {
    // The term belongs to the results page; leaving it must not keep the box filled.
    if (!pathname.startsWith("/products")) {
      setSearchTerm("")
      return
    }
    setSearchTerm(urlSearch)
    if (urlSearch) setSearchOpen(false)
  }, [pathname, urlSearch])

  useEffect(() => {
    const stored = readStoredTheme()
    if (stored) {
      applyThemeToDocument(stored)
      setIsDark(stored === "dark")
      return
    }
    setIsDark(document.documentElement.classList.contains("dark"))
  }, [])

  const toggleTheme = () => {
    const nextTheme: ThemeMode = isDark ? "light" : "dark"
    setIsDark(nextTheme === "dark")
    applyThemeToDocument(nextTheme)
    persistTheme(nextTheme)
  }

  const searchState = searchPanelState({
    pending: isSearchPending,
    error: searchError,
    count: searchResults?.items?.length ?? 0,
  })

  const companyLogo = bannersData?.company_logo
  const originalCompanyName = isAuthenticated && user
    ? (user.companyName || user.companyUrl.replace(/https?:\/\//, "").split(".")[0] || "B2B Portal")
    : "B2B Portal"
  const isBrandedTenant =
    Boolean(brand) &&
    !brand?.isDefault &&
    (Boolean(brand?.branding.logoUrl) || Boolean(brand?.features.distinctShell))
  const companyName = isBrandedTenant ? brand!.branding.productName : originalCompanyName
  const hasTenantLogo = isBrandedTenant && Boolean(brand?.branding.logoUrl)
  const isDistinctShell = Boolean(brand?.features.distinctShell)
  const isWideLogo = Boolean(brand?.branding.logoAspectRatio)
  const isLoginRoute = pathname.startsWith("/login")
  const isSignupRoute = pathname.startsWith("/signup")
  const isContactRoute = pathname.startsWith("/contact")
  const isGuestAuthRoute = isLoginRoute || isSignupRoute || isContactRoute
  const orderByLine = formatOrderByLine(orderSummary)
  const creditWidget = resolveCreditWidgetState(accountStatus)
  const creditCustomerName =
    orderSummary?.customer_name || user?.fullName || user?.companyName || ""
  const avatarInitials =
    (user?.fullName || user?.email || "")
      .split(" ")
      .filter((part) => part.length > 0)
      .map((part) => part[0]?.toUpperCase())
      .join("")
      .slice(0, 2) || "U"

  const isNavActive = (item: (typeof NAV_LINKS)[number]) => {
    const params = searchParams
    if (item.href === "/orders") return pathname.startsWith("/orders")
    if ("home" in item) return pathname === "/"
    if ("categories" in item) return params.has("category")
    if (item.href.includes("off=1")) return params.get("off") === "1"
    if (item.href.includes("top=1")) return params.get("top") === "1"
    return false
  }

  const renderMainNav = (className: string) => (
    <nav className={className} aria-label="Main navigation">
      {NAV_LINKS.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          onClick={(e) => handleNavClick(item, e)}
          className={cn(
            "whitespace-nowrap border-b-2 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] hover:text-primary lg:tracking-[0.16em]",
            isNavActive(item)
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )

  // Stay on the guest header until the login route is left. login() commits the
  // session before the home navigation finishes, so the password form is still on screen.
  const headerVariant = resolveHeaderVariant(pathname, isAuthenticated, authLoading)

  const logo = (
    <Link
      href="/"
      className="flex items-center justify-center min-w-0 shrink-0"
      aria-label={companyName}
    >
      {hasTenantLogo ? (
        <TenantLogo
          className={cn(
            "h-9 w-9 sm:h-11 sm:w-11",
            isWideLogo && "h-8 w-auto sm:h-10 sm:w-auto"
          )}
          size={44}
          priority
        />
      ) : bannersLoading ? (
        <Skeleton className="h-9 w-28 rounded-md" aria-hidden />
      ) : companyLogo ? (
        <div className="relative h-9 w-28 bg-transparent sm:h-11 sm:w-36">
          <TransparentLogo
            src={companyLogo}
            alt={companyName}
            className="absolute inset-0"
            priority
          />
        </div>
      ) : (
        <PortalWordmark name={companyName} />
      )}
    </Link>
  )

  if (headerVariant === "pending") return null

  if (headerVariant === "guest") {
    return (
      <>
        <GuestLoginHeader />
        <AnnouncementPopup
          announcement={bannersData?.announcement_popup ?? null}
          disabled={isGuestAuthRoute}
        />
      </>
    )
  }

  return (
    <>
      <header
        className={cn(
          "site-chrome sticky top-0 z-50 w-full border-b border-black/5 dark:border-white/10",
          isDistinctShell && "border-primary/20 shadow-sm shadow-primary/5"
        )}
      >
        {isDistinctShell && (
          <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/70 to-primary/20" aria-hidden />
        )}

        <div className="border-b border-black/10 dark:border-white/10">
        <div className="relative mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-3 sm:flex-nowrap sm:gap-4 sm:px-6">
          <div className="md:hidden">{logo}</div>

          <div ref={searchBoxRef} className="group relative min-w-0 flex-1 max-sm:order-last max-sm:basis-full md:max-w-[16rem] lg:max-w-xs">
            <Search className="pointer-events-none absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary z-10" />
            <Input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Search items"
              aria-expanded={searchOpen}
              placeholder="Search items"
              value={searchTerm}
              onChange={(e) => {
                const value = e.target.value
                setSearchOpen(true)
                if (!value.trim()) {
                  clearHeaderSearch()
                  return
                }
                setSearchTerm(value)
              }}
              onFocus={() => setSearchOpen(true)}
              onClick={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (!searchOpen) clearHeaderSearch()
                  setSearchOpen(false)
                } else if (e.key === "Enter" && searchTerm.trim().length >= SEARCH_MIN_CHARS) {
                  handleSearchSubmit()
                }
              }}
              className={cn(
                "h-10 w-full min-w-0 rounded-none border-0 bg-transparent pl-6 pr-3 text-base shadow-none sm:text-sm focus-visible:ring-0",
                searchTerm.trim().length >= SEARCH_MIN_CHARS
                  ? "pr-[4.25rem] sm:pr-24"
                  : searchTerm
                    ? "pr-9 sm:pr-12"
                    : "pr-3"
              )}
            />
            {searchTerm ? (
              <div className="absolute inset-y-0 right-0 flex items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={() => {
                    clearHeaderSearch()
                    setSearchOpen(true)
                  }}
                  aria-label="Clear search"
                  className="h-7 w-7 rounded-full bg-muted hover:bg-muted-foreground/20 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
                {searchTerm.trim().length >= SEARCH_MIN_CHARS ? (
                  <button
                    type="button"
                    onClick={handleSearchSubmit}
                    aria-label="Submit search"
                    className="h-7 w-7 rounded-full bg-primary hover:bg-primary/90 flex items-center justify-center transition-colors shrink-0"
                  >
                    <ArrowRight className="h-4 w-4 text-primary-foreground" />
                  </button>
                ) : null}
              </div>
            ) : null}

            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-foreground/40 dark:bg-white/45"
              aria-hidden
            />

            <AnimatePresence>
              {searchOpen && isAuthenticated && searchTerm.trim().length < SEARCH_MIN_CHARS && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="absolute left-0 right-0 top-full z-[100] mt-2 max-h-[65vh] overflow-hidden rounded-2xl border border-border bg-background shadow-2xl sm:right-auto sm:max-h-[min(560px,75vh)] sm:w-[22rem] sm:max-w-[calc(100vw-2rem)]"
                  onMouseDown={(event) => {
                    const target = event.target
                    if (target instanceof HTMLElement && target.closest("a,button")) return
                    event.preventDefault()
                  }}
                >
                  <div data-lenis-prevent className="max-h-[65vh] overflow-y-auto overflow-x-hidden sm:max-h-[min(560px,75vh)]">
                    <SearchOpenPanel
                      recentSearches={recentSearches}
                      onPickRecent={handlePickRecent}
                      onClearRecent={handleClearRecent}
                      onNavigate={() => {
                        setSearchTerm("")
                        closeSearchPanel()
                      }}
                    />
                  </div>
                </motion.div>
              )}
              {searchOpen && searchTerm.trim().length >= SEARCH_MIN_CHARS && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="absolute left-0 right-0 top-full z-[100] mt-2 overflow-hidden rounded-2xl border border-border bg-background shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    data-lenis-prevent
                    className="max-h-[65vh] overflow-y-auto overflow-x-hidden sm:max-h-[min(500px,70vh)]"
                  >
                    {searchState === "loading" ? (
                      <div className="p-3 sm:p-4 space-y-3">
                        {[1, 2, 3, 4].map((i) => (
                          <div key={i} className="flex items-center gap-3 min-w-0">
                            <Skeleton className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl shrink-0" />
                            <div className="space-y-2 flex-1 min-w-0">
                              <Skeleton className="h-4 w-3/4" />
                              <Skeleton className="h-3 w-1/3" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : searchState === "results" ? (
                      <>
                        <div className="p-2">
                          <div className="px-2 py-1.5 text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                            Products ({searchResults.items.length})
                          </div>
                          <div className="space-y-1">
                            {searchResults.items.slice(0, 8).map((item: any) => {
                              const priceDisplay = getPriceDisplay({
                                basePrice: Number(item.price_list_rate ?? item.rate ?? 0),
                                currency: user?.defaultCurrency,
                              })
                              const priceLabel =
                                priceDisplay.kind === "range"
                                  ? `${priceDisplay.minLabel} - ${priceDisplay.maxLabel}`
                                  : priceDisplay.kind === "single"
                                    ? priceDisplay.label
                                    : ""

                              return (
                                <Link
                                  key={item.item_code}
                                  href={`/products/${item.item_code}`}
                                  onClick={() => {
                                    rememberSearch(searchTerm)
                                    setSearchTerm("")
                                    closeSearchPanel()
                                  }}
                                  className="flex items-start sm:items-center gap-3 p-2.5 sm:p-3 hover:bg-primary/5 rounded-xl transition-all group border border-transparent hover:border-primary/20 min-w-0 w-full"
                                >
                                  <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl bg-muted/50 relative overflow-hidden shrink-0 border border-border/50">
                                    <Image
                                      src={
                                        getThumbnailImageUrl(getFirstImageUrl(item.image), getApiBaseUrl()) ||
                                        NO_IMAGE_SRC
                                      }
                                      alt={toPlainText(item.item_name) || "Product"}
                                      fill
                                      className="object-contain p-1.5 sm:p-2 group-hover:scale-110 transition-transform"
                                      onError={(event) => {
                                        const img = event.currentTarget
                                        if (img.src.includes("no-image.svg")) return
                                        img.src = NO_IMAGE_SRC
                                      }}
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0 overflow-hidden">
                                    <p className="text-sm font-bold group-hover:text-primary transition-colors line-clamp-2 break-words">
                                      {toPlainText(item.item_name)}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                                      <p className="text-xs font-black text-primary shrink-0">{priceLabel}</p>
                                      {item.item_group && (
                                        <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 bg-muted rounded truncate max-w-full">
                                          {item.item_group}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <Package className="hidden sm:block h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />
                                </Link>
                              )
                            })}
                          </div>
                        </div>

                        {searchResults?.categories && searchResults.categories.length > 0 && (
                          <>
                            <div className="border-t border-border/50 mx-2" />
                            <div className="p-2">
                              <div className="px-2 py-1.5 text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                                Categories
                              </div>
                              <div className="space-y-1">
                                {searchResults.categories.slice(0, 3).map((cat: any, idx: number) => (
                                  <Link
                                    key={idx}
                                    href={`/products?category=${encodeURIComponent(cat.label)}`}
                                    onClick={() => {
                                      rememberSearch(searchTerm)
                                      setSearchTerm("")
                                      closeSearchPanel()
                                    }}
                                    className="flex items-center gap-2 p-2.5 hover:bg-primary/5 rounded-lg transition-colors group"
                                  >
                                    <Tag className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                                    <span className="text-sm font-medium group-hover:text-primary">
                                      {cat.label}
                                    </span>
                                  </Link>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        {searchResults?.brands && searchResults.brands.length > 0 && (
                          <>
                            <div className="border-t border-border/50 mx-2" />
                            <div className="p-2">
                              <div className="px-2 py-1.5 text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                                Brands
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {searchResults.brands.slice(0, 5).map((brandItem: any, idx: number) => (
                                  <Link
                                    key={idx}
                                    href={`/products?brand=${encodeURIComponent(brandItem.label)}`}
                                    onClick={() => {
                                      rememberSearch(searchTerm)
                                      setSearchTerm("")
                                      closeSearchPanel()
                                    }}
                                    className="px-3 py-1.5 text-xs font-semibold bg-muted hover:bg-primary hover:text-primary-foreground rounded-lg transition-colors"
                                  >
                                    {brandItem.label}
                                  </Link>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        {searchResults?.pagination && searchResults.pagination.total_records > 8 && (
                          <>
                            <div className="border-t border-border/50 mx-2" />
                            <Link
                              href={`/products?search=${encodeURIComponent(searchTerm)}`}
                              onClick={() => {
                                rememberSearch(searchTerm)
                                setSearchTerm(searchTerm.trim())
                                closeSearchPanel()
                              }}
                              className="block p-3 text-center text-sm font-bold text-primary hover:bg-primary/5 transition-colors"
                            >
                              View all {searchResults.pagination.total_records} results →
                            </Link>
                          </>
                        )}
                      </>
                    ) : searchState === "error" ? (
                      <div className="p-8 text-center" role="alert">
                        <div className="flex flex-col items-center gap-2">
                          <p className="text-sm font-medium text-muted-foreground">
                            Search is unavailable. Try again.
                          </p>
                          <Button variant="outline" size="sm" onClick={() => void retrySearch()}>
                            Retry
                          </Button>
                        </div>
                      </div>
                    ) : searchTerm.trim().length >= SEARCH_MIN_CHARS ? (
                      <div className="p-8 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <Search className="h-8 w-8 text-muted-foreground opacity-50" />
                          <p className="text-sm font-medium text-muted-foreground">
                            No results found for &quot;{searchTerm}&quot;
                          </p>
                          <p className="text-xs text-muted-foreground/70">Try different keywords</p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="pointer-events-none absolute inset-y-0 left-1/2 hidden -translate-x-1/2 items-center md:flex">
            <div className="pointer-events-auto">{logo}</div>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <Link
              href="/products"
              className="hidden h-10 items-center gap-2 rounded-xl border border-primary/50 px-3.5 text-sm font-medium text-foreground hover:bg-primary/5 md:inline-flex"
            >
              <LayoutGrid className="h-4 w-4" aria-hidden />
              Shop now
            </Link>

            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden shrink-0 min-h-11 min-w-11 bg-transparent text-foreground hover:bg-primary/5"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[min(100%,20rem)] p-0">
                <SheetHeader className="px-4 py-4 border-b text-left">
                  <SheetTitle>Menu</SheetTitle>
                </SheetHeader>
                <nav className="flex flex-col p-2" aria-label="Mobile navigation">
                  <SheetClose asChild>
                    <Link
                      href="/products"
                      className="flex items-center gap-3 min-h-11 px-3 rounded-lg text-sm font-semibold hover:bg-primary/5 hover:text-primary transition-colors"
                    >
                      <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden />
                      Shop now
                    </Link>
                  </SheetClose>
                  {NAV_LINKS.map((item) => (
                    <SheetClose asChild key={item.label}>
                      <Link
                        href={item.href}
                        onClick={(e) => handleNavClick(item, e)}
                        className={cn(
                        "flex items-center min-h-11 px-3 rounded-lg text-sm font-medium hover:bg-primary/5 hover:text-primary transition-colors",
                        isNavActive(item) && "bg-primary/5 text-primary"
                      )}
                      >
                        {item.label}
                      </Link>
                    </SheetClose>
                  ))}
                  <SheetClose asChild>
                    <Link
                      href="/return-requests"
                      className="flex items-center min-h-11 px-3 rounded-lg text-sm font-medium hover:bg-primary/5 hover:text-primary transition-colors"
                    >
                      Returns
                    </Link>
                  </SheetClose>
                </nav>
              </SheetContent>
            </Sheet>

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="inline-flex shrink-0 bg-transparent text-foreground hover:bg-primary/5 md:h-10 md:w-10 md:rounded-xl md:border md:border-black/10 dark:md:border-white/15"
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              asChild
              className="relative shrink-0 overflow-visible bg-transparent text-foreground hover:bg-primary/5 md:h-10 md:w-10 md:rounded-xl md:border md:border-black/10 dark:md:border-white/15"
            >
              <Link
                href="/cart"
                data-cart-icon=""
                aria-label={
                  cartCount > 0
                    ? `Shopping cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`
                    : "Shopping cart"
                }
              >
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && (
                  <span
                    aria-hidden
                    data-cart-badge=""
                    className="pointer-events-none absolute -right-1 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none text-primary-foreground"
                  >
                    {cartCount > 99 ? "99+" : cartCount}
                  </span>
                )}
              </Link>
            </Button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-1 rounded-full bg-transparent p-0 hover:bg-transparent md:ml-2"
                  aria-label="Account menu"
                >
                  {isAuthenticated && user ? (
                    <Avatar className="h-9 w-9 md:h-10 md:w-10">
                      <AvatarFallback className="bg-primary text-primary-foreground text-xs font-semibold">
                        {avatarInitials}
                      </AvatarFallback>
                    </Avatar>
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground md:h-10 md:w-10">
                      <User className="h-4 w-4" />
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {isAuthenticated && user ? (
                  <>
                    <div className="flex items-center justify-start gap-2 p-2">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium leading-none">{user.fullName}</p>
                        <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/my-accounts">My Profile</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/orders">My Orders</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/return-requests">Return Requests</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/statements">My Statements</Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={async () => {
                        await logout()
                      }}
                      className="text-destructive focus:text-destructive"
                    >
                      Logout
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem asChild>
                    <Link href="/login">Login</Link>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        </div>

        {isAuthenticated && (
          <div className="mx-auto max-w-7xl px-3 py-2.5 sm:px-6">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Order by
                </p>
                <p className="truncate text-sm font-medium text-foreground">
                  {orderByLine || "Delivery window to be confirmed"}
                </p>
              </div>

              {renderMainNav("hidden items-center justify-center gap-5 lg:flex")}

              <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-end sm:gap-4">
                <div className="min-w-0 sm:text-right">
                  <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Credit available
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {creditCustomerName}
                  </p>
                </div>
                {creditWidget.kind === "amount" && (
                  <p className="shrink-0 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    {formatPrice(creditWidget.availableCredit, user?.defaultCurrency)}
                  </p>
                )}
                {creditWidget.kind === "no-limit" && !accountStatusLoading && (
                  <p className="shrink-0 text-sm font-medium text-muted-foreground">
                    Not set
                  </p>
                )}
              </div>
            </div>

            {renderMainNav(
              "mt-2 hidden items-center justify-center gap-4 overflow-x-auto pb-0.5 md:flex lg:hidden"
            )}
          </div>
        )}
      </header>
      <AnnouncementPopup
        announcement={bannersData?.announcement_popup ?? null}
        disabled={isGuestAuthRoute}
      />
    </>
  )
}
