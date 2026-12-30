"use client"

import "./home.css"
import Link from "next/link"
import { useEffect, useMemo } from "react"
import { ArrowRight, RefreshCw, Tag, Truck, WandSparkles } from "lucide-react"
import { HeroCarousel } from "@/components/hero-carousel"
import { HomeCategoryRail, type HomeCategory } from "@/components/home/home-category-rail"
import { HomeProductCard } from "@/components/home/home-product-card"
import { StickyDealCards } from "@/components/sticky-deal-cards"
import { Skeleton } from "@/components/ui/skeleton"
import { useItemGroupTree, type ItemGroupNode } from "@/hooks/useItemGroupTree"
import { useLastBoughtDates } from "@/hooks/useLastBoughtDates"
import { useNewArrivals } from "@/hooks/useNewArrivals"
import { useAccountStatus } from "@/lib/api/account-status"
import {
  useBannersAndDeals,
  useItems,
  useMostBoughtItems,
  useTopSellingItems,
} from "@/lib/api/hooks"
import { useCustomerOrderSummary } from "@/lib/api/customer-summary"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { adaptCatalogProduct } from "@/features/products/all-products-adapter"
import type { CatalogProduct } from "@/features/products/all-products-types"
import { formatOrderDateShort } from "@/features/orders/my-orders-status"
import { formatPrice } from "@/lib/utils/currency"
import { scrollBelowSiteHeader } from "@/lib/utils/scroll-below-header"
import { defaultHeroBanners } from "@/lib/content/default-home-marketing"

const CATEGORY_TINTS = [
  "#fbefe3",
  "#eef4e6",
  "#f7ede6",
  "#eaf1f6",
  "#ebf3e4",
  "#e6f4ee",
  "#fbf1de",
  "#f6e9e9",
]

const listingRows = (payload: unknown): Record<string, unknown>[] => {
  if (!payload || typeof payload !== "object") return []
  const data = payload as {
    message?: { items?: unknown; data?: unknown; item_list?: unknown }
    items?: unknown
  }
  const rows = data.message?.items || data.message?.data || data.message?.item_list || data.items || []
  return Array.isArray(rows)
    ? rows.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    : []
}

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

const packOf = (row: Record<string, unknown>): string =>
  textOf(row.pack_size) || textOf(row.custom_pack_size) || textOf(row.custom_pack) || textOf(row.packing)

const lastOrderedOf = (row: Record<string, unknown>): string =>
  textOf(row.last_purchase_date) ||
  textOf(row.last_ordered_on) ||
  textOf(row.last_order_date) ||
  textOf(row.last_ordered_date) ||
  textOf(row.last_bought) ||
  textOf(row.transaction_date)

const claimPercentOf = (row: Record<string, unknown>): number | null => {
  const raw = row.claimed_percent ?? row.claim_percent ?? row.percent_claimed ?? row.claimed
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) return null
  return Math.round(parsed)
}

const categoryCount = (node: ItemGroupNode): number | null => {
  const record = node as ItemGroupNode & Record<string, unknown>
  const raw = record.item_count ?? record.product_count ?? record.count ?? record.total_items
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

const parentCategories = (tree: ItemGroupNode[] | undefined): ItemGroupNode[] => {
  if (!tree?.length) return []
  const root = tree[0]
  if (root?.children?.length) return root.children
  return tree.filter((item) => item.value !== "All Item Groups")
}

const descriptionParagraphs = (value: string): string[] =>
  value
    .split(/\n+/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean)

type HomeCard = {
  product: CatalogProduct
  pack: string
  lastOrdered: string
  claimPercent: number | null
}

const TileIcon = ({ name }: { name: string }) => {
  if (name === "tag") return <Tag size={22} strokeWidth={1.8} aria-hidden="true" />
  if (name === "again") return <RefreshCw size={22} strokeWidth={1.8} aria-hidden="true" />
  if (name === "spark") return <WandSparkles size={22} strokeWidth={1.8} aria-hidden="true" />
  return <Truck size={22} strokeWidth={1.8} aria-hidden="true" />
}

const toHomeCard = (row: Record<string, unknown>): HomeCard | null => {
  const product = adaptCatalogProduct(row)
  if (!product.id) return null
  return {
    product,
    pack: packOf(row),
    lastOrdered: lastOrderedOf(row),
    claimPercent: claimPercentOf(row),
  }
}

export default function HomePage() {
  const { user } = useAuth()
  const { cart } = useCartContext()
  const {
    data: accountStatus,
    isLoading: accountStatusLoading,
    isValidating: accountStatusValidating,
  } = useAccountStatus()
  const {
    data: bannersData,
    error: bannersError,
    isLoading: bannersLoading,
    isValidating: bannersValidating,
    mutate: retryBanners,
  } = useBannersAndDeals()
  const { data: orderSummary } = useCustomerOrderSummary()
  const {
    data: categoryTree,
    error: categoriesError,
    isLoading: categoriesLoading,
    mutate: retryCategories,
  } = useItemGroupTree(false)
  const {
    data: catalogueData,
    error: catalogueError,
    isLoading: catalogueLoading,
    mutate: retryCatalogue,
  } = useItems({ page: 1, page_size: 100 })
  const {
    data: mostBoughtData,
    error: mostBoughtError,
    isLoading: mostBoughtLoading,
    mutate: retryMostBought,
  } = useMostBoughtItems({
    page: 1,
    page_size: 12,
    time_frame: "6 months",
  })
  const { data: topSelling, isLoading: topSellingLoading } = useTopSellingItems()
  const {
    data: newArrivalsData,
    error: newArrivalsError,
    isLoading: newArrivalsLoading,
    mutate: retryNewArrivals,
  } = useNewArrivals({
    page: 1,
    page_size: 20,
  })

  const checkingAccount =
    Boolean(user?.customerId) &&
    !accountStatus &&
    (accountStatusLoading || accountStatusValidating)

  const waitingForBanners = !bannersData && (bannersLoading || bannersValidating)

  useEffect(() => {
    if (typeof window === "undefined") return
    if (checkingAccount) return
    if (window.location.hash !== "#categories") return

    const scrollToCategories = () => {
      scrollBelowSiteHeader("categories", "auto")
    }
    scrollToCategories()
    const frame = window.requestAnimationFrame(scrollToCategories)
    const timer = window.setTimeout(scrollToCategories, 350)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [checkingAccount, waitingForBanners, categoriesLoading])

  const liveBanners = (bannersData?.banners || [])
    .filter((banner) => banner.image_url)
    .map((banner, index) => ({
      id: String(index),
      image_url: banner.image_url,
      image: banner.image_url,
      title: banner.title,
      subtitle: banner.subtitle,
      redirect_url: banner.redirect_url,
    }))
  const displayBanners = liveBanners.length > 0 ? liveBanners : defaultHeroBanners
  const catalogueCards = useMemo(
    () => listingRows(catalogueData).map(toHomeCard).filter((card): card is HomeCard => card != null),
    [catalogueData]
  )
  const boughtCards = useMemo(
    () => listingRows(mostBoughtData).map(toHomeCard).filter((card): card is HomeCard => card != null),
    [mostBoughtData]
  )
  const currentDeals = catalogueCards
    .filter(
      (card) =>
        card.product.price > 0 &&
        (Boolean(card.product.mrp) ||
          (card.product.discountPercent != null && card.product.discountPercent > 0) ||
          card.product.hasDiscount)
    )
    .slice(0, 12)
  const boughtCodes = useMemo(() => boughtCards.map((card) => card.product.id), [boughtCards])
  const lastBoughtDates = useLastBoughtDates(boughtCodes)

  const newArrivals = useMemo(
    () =>
      (newArrivalsData?.items || [])
        .map(toHomeCard)
        .filter((card): card is HomeCard => card != null),
    [newArrivalsData]
  )
  const newArrivalCount = newArrivalsData?.pagination?.total_records ?? newArrivals.length
  const newArrivalDetail = "Received in the last 2 months"

  const topSellerIds = new Set((topSelling || []).map((row) => row.item_code))
  const bestCards = catalogueCards.filter(
    (card) => card.product.isTopSeller || topSellerIds.has(card.product.id)
  )
  const bestSource =
    bestCards.length > 0
      ? bestCards
      : (topSelling || [])
          .map((row) => toHomeCard(row as Record<string, unknown>))
          .filter((card): card is HomeCard => card != null)
  const categories: HomeCategory[] = parentCategories(categoryTree)
    .slice()
    .sort((a, b) => {
      const rankA = a.custom_priority_rank ? Number(a.custom_priority_rank) : 999
      const rankB = b.custom_priority_rank ? Number(b.custom_priority_rank) : 999
      return rankA - rankB
    })
    .map((node, index) => ({
      value: node.value,
      label: node.label || node.title || node.value,
      image: node.image,
      count: categoryCount(node),
      tint: CATEGORY_TINTS[index % CATEGORY_TINTS.length],
    }))

  const liveDeals = bannersData?.deals || []
  const dealTitles = liveDeals.map((deal) => deal.title)

  // Only sections left with nothing to show; cached data stays on screen.
  const failedSections = [
    { failed: bannersError && !bannersData, retry: retryBanners },
    { failed: categoriesError && !categoryTree, retry: retryCategories },
    { failed: catalogueError && !catalogueData, retry: retryCatalogue },
    { failed: mostBoughtError && !mostBoughtData, retry: retryMostBought },
    { failed: newArrivalsError && !newArrivalsData, retry: retryNewArrivals },
  ].filter((section) => section.failed)

  const customerName =
    orderSummary?.customer_name || user?.fullName || user?.companyName || ""
  const homeHeading = bannersData?.b2b_sub_heading || ""
  const aboutHeading = bannersData?.description_heading || ""
  const aboutParagraphs = descriptionParagraphs(bannersData?.description || "")
  const priceListUrl = bannersData?.price_list_url || ""
  const freeDeliveryThreshold = bannersData?.free_delivery_threshold
  const cartTotal = Number(cart?.grand_total ?? cart?.total ?? 0)
  const deliveryRemaining =
    freeDeliveryThreshold != null ? Math.max(0, freeDeliveryThreshold - cartTotal) : null
  const deliveryProgress =
    freeDeliveryThreshold != null
      ? Math.min(100, Math.round((cartTotal / freeDeliveryThreshold) * 100))
      : 0

  const tiles = [
    freeDeliveryThreshold != null
      ? {
          key: "delivery",
          href: "/cart",
          background: "#ddefe0",
          iconBackground: "#0b6b1d",
          icon: "truck",
          title: `Free delivery over ${formatPrice(freeDeliveryThreshold, user?.defaultCurrency)}`,
          detail:
            deliveryRemaining && deliveryRemaining > 0
              ? `Add ${formatPrice(deliveryRemaining, user?.defaultCurrency)} more to this order`
              : "This order qualifies for free delivery",
          meter: deliveryProgress,
        }
      : null,
    dealTitles.length > 0
      ? {
          key: "schemes",
          href: "#schemes",
          background: "#fce5d3",
          iconBackground: "#c2410c",
          icon: "tag",
          title: `${dealTitles.length} trade scheme${dealTitles.length === 1 ? "" : "s"} live`,
          detail: dealTitles.slice(0, 3).join(", "),
          meter: null,
        }
      : null,
    boughtCards.length > 0
      ? {
          key: "again",
          href: "#buy-again",
          background: "#dee7fc",
          iconBackground: "#1d4ed8",
          icon: "again",
          title: "Buy it again",
          detail: `${boughtCards.length} item${boughtCards.length === 1 ? "" : "s"} you order often`,
          meter: null,
        }
      : null,
    newArrivalCount > 0
      ? {
          key: "new",
          href: "#new-arrivals",
          background: "#ebe0fc",
          iconBackground: "#7c3aed",
          icon: "spark",
          title: `${newArrivalCount} new arrival${newArrivalCount === 1 ? "" : "s"}`,
          detail: newArrivalDetail,
          meter: null,
        }
      : null,
  ].filter((tile): tile is NonNullable<typeof tile> => tile != null)

  if (checkingAccount) {
    return (
      <div className="hm min-h-screen" aria-busy="true" aria-live="polite">
        <div className="hm-wrap" style={{ paddingTop: 22 }}>
          <Skeleton className="hm-skel" aria-label="Loading home" />
        </div>
      </div>
    )
  }

  return (
    <div className="hm min-h-screen">
      <div className="hm-wrap hm-intro">
        <div className="hm-head">
          <div>
            {homeHeading ? <h1>{homeHeading}</h1> : null}
            {customerName ? <p className="hm-sub">Trade prices for {customerName}</p> : null}
          </div>
          {priceListUrl ? (
            <a href={priceListUrl} target="_blank" rel="noreferrer">
              Download price list →
            </a>
          ) : null}
        </div>

        {failedSections.length > 0 ? (
          <p className="hm-sub" role="alert" style={{ marginBottom: 14 }}>
            Some of this page could not be loaded.{" "}
            <button
              type="button"
              className="hm-link underline"
              onClick={() => failedSections.forEach((section) => void section.retry())}
            >
              Retry
            </button>
          </p>
        ) : null}

        {waitingForBanners ? (
          <Skeleton className="hm-skel" aria-label="Loading banners" />
        ) : displayBanners.length > 0 ? (
          <HeroCarousel banners={displayBanners} />
        ) : null}

        {tiles.length > 0 ? (
          <div className="hm-tiles">
            {tiles.map((tile) => (
              <Link key={tile.key} href={tile.href} className="hm-tile" style={{ background: tile.background }}>
                <i style={{ background: tile.iconBackground }} aria-hidden="true">
                  <TileIcon name={tile.icon} />
                </i>
                <span style={{ flex: 1 }}>
                  <b>{tile.title}</b>
                  <small>{tile.detail}</small>
                  {tile.meter != null ? (
                    <span className="hm-meter">
                      <span style={{ width: `${tile.meter}%` }} />
                    </span>
                  ) : null}
                </span>
                <span className="hm-tile-go" style={{ color: tile.iconBackground }} aria-hidden="true">
                  <ArrowRight size={16} strokeWidth={2.2} />
                </span>
              </Link>
            ))}
          </div>
        ) : null}
      </div>

      {catalogueLoading || currentDeals.length > 0 ? (
        <section className="hm-band hm-band-alt">
          <div className="hm-wrap">
            <div className="hm-head">
              <div>
                <h2>Current deals</h2>
                <p className="hm-sub">Trade prices on offer now, while stock lasts</p>
              </div>
            </div>
            {currentDeals.length === 0 ? (
              <div className="hm-skel" aria-label="Loading deals" />
            ) : (
              <div className="hm-scroll">
                {currentDeals.map((card) => (
                  <HomeProductCard
                    key={card.product.id}
                    product={card.product}
                    claimPercent={card.claimPercent ?? undefined}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      <section className="hm-band" id="categories">
        <div className="hm-wrap">
          <div className="hm-head">
            <div>
              <h2>Shop by category</h2>
              <p className="hm-sub">
                {categories.length > 0
                  ? `${categories.length} categor${categories.length === 1 ? "y" : "ies"}`
                  : "Browse the range"}
              </p>
            </div>
            <Link className="hm-link" href="/products">
              See all categories →
            </Link>
          </div>
          {categoriesLoading ? (
            <div className="hm-skel" aria-label="Loading categories" />
          ) : (
            <HomeCategoryRail categories={categories} />
          )}
        </div>
      </section>

      {liveDeals.length > 0 ? (
        <section className="hm-band hm-band-alt" id="schemes">
          <div className="hm-wrap">
            <div className="hm-head">
              <div>
                <h2>Trade schemes</h2>
              </div>
              <Link className="hm-link" href="/products">
                View all →
              </Link>
            </div>
            <StickyDealCards cardsOnly />
          </div>
        </section>
      ) : null}

      {mostBoughtLoading || boughtCards.length > 0 ? (
        <section className="hm-band" id="buy-again">
          <div className="hm-wrap">
            <div className="hm-head">
              <div>
                <h2>Buy it again</h2>
                <p className="hm-sub">Your usual order, ready to add</p>
              </div>
              <Link className="hm-link" href="/products?previously_bought=true">
                See all{boughtCards.length > 0 ? ` ${boughtCards.length}` : ""} →
              </Link>
            </div>
            {boughtCards.length === 0 ? (
              <div className="hm-skel" aria-label="Loading previously bought items" />
            ) : (
              <div className="hm-scroll">
                {boughtCards.map((card) => (
                  <HomeProductCard
                    key={card.product.id}
                    product={card.product}
                    pack={card.pack}
                    note={
                      card.lastOrdered || lastBoughtDates[card.product.id.toLowerCase()]
                        ? `Last ordered ${formatOrderDateShort(
                            card.lastOrdered || lastBoughtDates[card.product.id.toLowerCase()]
                          )}`
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {catalogueLoading || topSellingLoading || bestSource.length > 0 ? (
        <section className="hm-band hm-band-alt">
          <div className="hm-wrap">
            <div className="hm-head">
              <div>
                <h2>Best sellers</h2>
                <p className="hm-sub">Top sellers from the range</p>
              </div>
              <Link className="hm-link" href="/products?top=1">
                See all →
              </Link>
            </div>
            {bestSource.length === 0 ? (
              <div className="hm-skel" aria-label="Loading best sellers" />
            ) : (
              <div className="hm-scroll">
                {bestSource.slice(0, 12).map((card) => (
                  <HomeProductCard key={card.product.id} product={card.product} pack={card.pack} />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {newArrivalsLoading || newArrivals.length > 0 ? (
        <section className="hm-band" id="new-arrivals">
          <div className="hm-wrap">
            <div className="hm-head">
              <div>
                <h2>New arrivals</h2>
                <p className="hm-sub">Received in the last 2 months</p>
              </div>
              <Link className="hm-link" href="/new-arrivals">
                See all →
              </Link>
            </div>
            {newArrivals.length === 0 ? (
              <div className="hm-skel" aria-label="Loading new arrivals" />
            ) : (
              <div className="hm-scroll">
                {newArrivals.map((card) => (
                  <HomeProductCard
                    key={card.product.id}
                    product={card.product}
                    pack={card.pack}
                    flag="New"
                    flagColor="#0b6b1d"
                    note={
                      card.product.addedDate
                        ? `Arrived ${formatOrderDateShort(card.product.addedDate)}`
                        : undefined
                    }
                    noteMark={card.product.addedDate ? "spark" : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      <section className="hm-band hm-band-alt">
        <div className="hm-wrap hm-why-grid">
          <Link href="/products" className="hm-why">
            <b>Quick order</b>
            Find products and add them to your cart
          </Link>
          <Link href="/products" className="hm-why">
            <b>Trade prices</b>
            Prices set for your trade account
          </Link>
          <Link href="/statements" className="hm-why">
            <b>Centralised invoicing</b>
            Every invoice and statement in one place
          </Link>
          <Link href="/return-requests" className="hm-why">
            <b>Easy returns</b>
            Raise a return from your order
          </Link>
        </div>
      </section>

      {aboutHeading || aboutParagraphs.length > 0 || bestSource.length > 0 ? (
        <section className="hm-band">
          <div className="hm-wrap hm-about">
            {aboutHeading || aboutParagraphs.length > 0 ? (
              <div>
                {aboutHeading ? <h2>{aboutHeading}</h2> : null}
                {aboutParagraphs.map((paragraph) => (
                  <p key={paragraph} className="hm-sub">
                    {paragraph}
                  </p>
                ))}
              </div>
            ) : null}
            {bestSource.length > 0 ? (
              <div>
                <h2 style={{ fontSize: 16, marginBottom: 12 }}>Best selling</h2>
                <div className="hm-chips">
                  {bestSource.slice(0, 10).map((card) => (
                    <Link key={card.product.id} href={`/products/${encodeURIComponent(card.product.id)}`}>
                      {card.product.name}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  )
}
