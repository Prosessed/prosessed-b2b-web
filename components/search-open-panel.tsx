"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { adaptCatalogProduct } from "@/features/products/all-products-adapter"
import type { CatalogProduct } from "@/features/products/all-products-types"
import { useItemGroupTree, type ItemGroupNode } from "@/hooks/useItemGroupTree"
import { getApiBaseUrl } from "@/lib/api/client"
import { useItems, useMostBoughtItems } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import {
  brandTilesFromListing,
  listingRows,
  openSearchSections,
  packOf,
} from "@/lib/search/open-search"
import { cn } from "@/lib/utils"
import { formatPrice } from "@/lib/utils/currency"
import {
  getDisplayImageUrl,
  getThumbnailImageUrl,
  NO_IMAGE_SRC,
} from "@/lib/utils/image-url"
import { Clock } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

type SearchUsual = {
  product: CatalogProduct
  pack: string
}

type SearchCategoryTile = {
  value: string
  label: string
  image?: string
}

type SearchOpenPanelProps = {
  recentSearches: string[]
  onPickRecent: (term: string) => void
  onClearRecent: () => void
  onNavigate: () => void
}

const parentCategories = (tree: ItemGroupNode[] | undefined): SearchCategoryTile[] => {
  if (!tree?.length) return []
  const root = tree[0]
  const nodes = root?.children?.length
    ? root.children
    : tree.filter((item) => item.value !== "All Item Groups")

  return nodes
    .slice()
    .sort((a, b) => {
      const rankA = a.custom_priority_rank ? Number(a.custom_priority_rank) : 999
      const rankB = b.custom_priority_rank ? Number(b.custom_priority_rank) : 999
      return rankA - rankB
    })
    .map((node) => ({
      value: node.value,
      label: node.label || node.title || node.value,
      image: node.image,
    }))
    .filter((node) => node.label)
}

const TileImage = ({
  src,
  alt,
  className,
  rounded,
}: {
  src?: string
  alt: string
  className?: string
  rounded?: "xl" | "full"
}) => {
  const listSrc = getThumbnailImageUrl(src, getApiBaseUrl(), 240) || NO_IMAGE_SRC
  const [imageSrc, setImageSrc] = useState(listSrc)

  useEffect(() => {
    setImageSrc(listSrc)
  }, [listSrc])

  const handleError = () => {
    const original = getDisplayImageUrl(src, getApiBaseUrl())
    if (original && imageSrc !== original) {
      setImageSrc(original)
      return
    }
    setImageSrc(NO_IMAGE_SRC)
  }

  return (
    <span
      className={cn(
        "relative block overflow-hidden bg-muted",
        rounded === "full" ? "rounded-full" : "rounded-xl",
        className
      )}
    >
      {/* Listing images use a thumbnail; the original file is the fallback. */}
      <img
        src={imageSrc}
        alt={alt}
        className="h-full w-full object-contain p-1.5"
        loading="lazy"
        decoding="async"
        onError={handleError}
      />
    </span>
  )
}

const priceLabel = (price: number, currency?: string | null): string => {
  if (!(price > 0)) return "Price unavailable"
  return formatPrice(price, currency)
}

export const SearchOpenPanel = ({
  recentSearches,
  onPickRecent,
  onClearRecent,
  onNavigate,
}: SearchOpenPanelProps) => {
  const { user } = useAuth()
  const { data: mostBoughtData, isLoading: usualsLoading } = useMostBoughtItems({
    page: 1,
    page_size: 12,
    time_frame: "6 months",
  })

  const usuals: SearchUsual[] = listingRows(mostBoughtData)
    .map((row) => {
      const product = adaptCatalogProduct(row)
      if (!product.id) return null
      return { product, pack: packOf(row) || product.unit }
    })
    .filter((row): row is SearchUsual => row != null)
    .slice(0, 4)

  const usualsReady = !usualsLoading || usuals.length > 0
  const sections = openSearchSections({
    recentCount: recentSearches.length,
    usualCount: usualsReady ? usuals.length : 1,
  })
  const needBrowse = usualsReady && usuals.length === 0

  const { data: categoryTree, isLoading: categoriesLoading } = useItemGroupTree(false)
  const { data: catalogueData, isLoading: brandsLoading } = useItems({
    page: 1,
    page_size: 20,
    enabled: needBrowse,
  })

  const allCategories = parentCategories(categoryTree)
  const categories = allCategories.slice(0, needBrowse ? 6 : 3)
  const brands = brandTilesFromListing(catalogueData?.message?.brands).slice(0, 6)
  const showCategories = usualsReady && sections.categories && (categoriesLoading || categories.length > 0)
  const showBrands = usualsReady && sections.brands && (brandsLoading || brands.length > 0)

  if (!user) return null

  return (
    <div className="p-3 sm:p-4">
      {sections.recent ? (
        <section aria-labelledby="search-recent-heading">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 id="search-recent-heading" className="text-sm font-bold text-foreground">
              Recent searches
            </h2>
            <button
              type="button"
              onClick={onClearRecent}
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
          </div>
          <ul className="mb-4">
            {recentSearches.map((term) => (
              <li key={term}>
                <button
                  type="button"
                  onClick={() => onPickRecent(term)}
                  className="flex w-full items-center gap-2 rounded-lg py-2 text-left text-sm text-foreground hover:bg-primary/5"
                >
                  <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{term}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!usualsReady ? (
        <section aria-label="Loading your usuals" className="space-y-3">
          {[1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-3">
              <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {usualsReady && sections.usuals ? (
        <section aria-labelledby="search-usuals-heading" className="mb-4">
          <h2 id="search-usuals-heading" className="mb-1 text-sm font-bold text-foreground">
            Your usuals
          </h2>
          <ul>
            {usuals.map(({ product, pack }) => (
              <li key={product.id}>
                <Link
                  href={`/products/${encodeURIComponent(product.id)}`}
                  onClick={onNavigate}
                  className="flex items-center gap-3 rounded-xl py-2 hover:bg-primary/5"
                >
                  <TileImage
                    src={product.imageUrl}
                    alt=""
                    className="h-12 w-12 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-semibold text-foreground">
                      {product.name}
                    </span>
                    {pack ? (
                      <span className="block truncate text-xs text-muted-foreground">{pack}</span>
                    ) : null}
                  </span>
                  <span className="max-w-[7.5rem] shrink-0 text-right text-sm font-semibold text-foreground">
                    {priceLabel(product.price, user.defaultCurrency)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {showCategories ? (
        <section aria-labelledby="search-categories-heading" className="mb-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="search-categories-heading" className="text-sm font-bold text-foreground">
              Categories
            </h2>
            {allCategories.length > categories.length ? (
              <Link
                href="/products"
                onClick={onNavigate}
                className="text-sm font-medium text-primary hover:underline"
              >
                View all categories →
              </Link>
            ) : null}
          </div>
          {categoriesLoading && categories.length === 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((tile) => (
                <Skeleton key={tile} className="aspect-square rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {categories.map((category) => (
                <Link
                  key={category.value}
                  href={`/products?category=${encodeURIComponent(category.value)}`}
                  onClick={onNavigate}
                  className="min-w-0 text-center"
                >
                  <TileImage
                    src={category.image}
                    alt=""
                    className="aspect-square w-full"
                  />
                  <span className="mt-1 line-clamp-2 text-xs font-medium text-foreground">
                    {category.label}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {showBrands ? (
        <section aria-labelledby="search-brands-heading">
          <h2 id="search-brands-heading" className="mb-2 text-sm font-bold text-foreground">
            Brands
          </h2>
          {brandsLoading && brands.length === 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((tile) => (
                <Skeleton key={tile} className="mx-auto h-16 w-16 rounded-full" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {brands.map((brand) => (
                <Link
                  key={brand.name}
                  href={`/products?brand=${encodeURIComponent(brand.name)}`}
                  onClick={onNavigate}
                  className="min-w-0 text-center"
                >
                  <TileImage
                    src={brand.image}
                    alt=""
                    rounded="full"
                    className="mx-auto h-16 w-16"
                  />
                  <span className="mt-1 line-clamp-2 text-xs font-medium text-foreground">
                    {brand.name}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
