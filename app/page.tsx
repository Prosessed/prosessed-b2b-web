"use client"

import { useEffect } from "react"
import { CategoryGrid } from "@/components/category-grid"
import { HeroCarousel } from "@/components/hero-carousel"
import { ProductRow } from "@/components/product-row"
import { StickyDealCards } from "@/components/sticky-deal-cards"
import { TaggedProductsRow } from "@/components/tagged-products-row"
import { Skeleton } from "@/components/ui/skeleton"
import { useBannersAndDeals } from "@/lib/api/hooks"
import { defaultHeroBanners } from "@/lib/content/default-home-marketing"

export default function HomePage() {
  const { data, isLoading, isValidating } = useBannersAndDeals()

  // Scroll to #categories when opening home with hash (e.g. from nav on another page)
  useEffect(() => {
    if (typeof window === "undefined") return
    if (window.location.hash !== "#categories") return
    const scrollToCategories = () => {
      const el = document.getElementById("categories")
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
    scrollToCategories()
    const t = window.setTimeout(scrollToCategories, 300)
    return () => window.clearTimeout(t)
  }, [])

  const heroBanners = (data?.banners || []).map((banner, index) => ({
    id: String(index),
    image_url: banner.image_url,
    image: banner.image_url,
    title: banner.title,
    subtitle: banner.subtitle,
    redirect_url: banner.redirect_url,
  }))

  // Only fall back to marketing defaults after a successful empty response —
  // never while loading/retrying (that was flashing defaults right after login).
  const waitingForBanners = !data || isLoading || isValidating
  const displayBanners = heroBanners.length > 0 ? heroBanners : defaultHeroBanners

  return (
    <div className="min-h-screen bg-background/50">
      <div className="container mx-auto px-4 py-6">
        {waitingForBanners && heroBanners.length === 0 ? (
          <Skeleton className="aspect-video rounded-lg" aria-label="Loading banners" />
        ) : (
          <HeroCarousel banners={displayBanners} />
        )}
      </div>

      <div className="container mx-auto px-4 pb-12">
        <StickyDealCards />
        <ProductRow
          title="Previously Bought Items"
          itemGroup=""
          categoryHref="/products?previously_bought=true"
          pageSize={10}
        />
        <TaggedProductsRow
          title="Hot Deals & Trending Products"
          categoryHref="/products?tagged=true"
          pageSize={10}
          showTagFilter={false}
        />
        {/* Anchor for nav "Categories" — scroll lands below Hot Deals & Trending */}
        <div id="categories" className="scroll-mt-24" aria-label="Product categories">
          <CategoryGrid />
        </div>

        {/* <ProductRow title="Dairy, Bread & Eggs" itemGroup="Dairy & Bakery" categoryHref="/products?category=dairy" />

        <ProductRow title="Snacks & Munchies" itemGroup="Snacks & Munchies" categoryHref="/products?category=snacks" />

        <ProductRow
          title="Fresh Fruits & Vegetables"
          itemGroup="Fruits & Vegetables"
          categoryHref="/products?category=fruits"
        /> */}
      </div>
    </div>
  )
}
