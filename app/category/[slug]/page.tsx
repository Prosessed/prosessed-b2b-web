"use client"

import Link from "next/link"
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, ChevronRight, PackageSearch } from "lucide-react"
import { Suspense, useEffect, useMemo } from "react"
import { ItemRelCard } from "@/components/item-detail/item-rel-card"
import { useBrandOptional } from "@/components/brand-provider"
import { SkeletonCard } from "@/components/skeleton-card"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useItems } from "@/lib/api/hooks"
import {
  buildRelCards,
  extractItems,
  type RelatedApiItem,
} from "@/lib/item-detail/related-items"

const PAGE_SIZE = 20

const SORT_OPTIONS = [
  { value: "name_asc", label: "Name: A to Z" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
] as const

type SortValue = (typeof SORT_OPTIONS)[number]["value"]

const DEFAULT_SORT: SortValue = "name_asc"

const isSortValue = (value: string | null): value is SortValue =>
  SORT_OPTIONS.some((option) => option.value === value)

const getItemPrice = (item: RelatedApiItem): number =>
  item.price_list_rate ?? item.rate ?? item.price ?? 0

const getItemName = (item: RelatedApiItem): string => item.item_name ?? item.name ?? ""

/**
 * TODO(api): get_items_from_item_group_vtwo only documents `sortByQty`, not name/price sort.
 * Sorting is applied client-side, so it only orders the items within the current page.
 */
const sortItems = (items: RelatedApiItem[], sort: SortValue): RelatedApiItem[] =>
  [...items].sort((a, b) => {
    if (sort === "price_asc") return getItemPrice(a) - getItemPrice(b)
    if (sort === "price_desc") return getItemPrice(b) - getItemPrice(a)
    return getItemName(a).localeCompare(getItemName(b), undefined, { sensitivity: "base" })
  })

const decodeSlug = (slug: string): string => {
  try {
    return decodeURIComponent(slug)
  } catch {
    return slug
  }
}

const CategoryPageContent = () => {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const params = useParams<{ slug: string }>()
  const brand = useBrandOptional()

  const category = decodeSlug(params.slug ?? "")
  const sortParam = searchParams.get("sort")
  const sort: SortValue = isSortValue(sortParam) ? sortParam : DEFAULT_SORT
  const page = Math.max(1, Math.floor(Number(searchParams.get("page"))) || 1)

  const { data, isLoading, error, mutate } = useItems({
    item_group: category,
    page,
    page_size: PAGE_SIZE,
    enabled: Boolean(category),
  })

  useEffect(() => {
    if (!category) return
    const productName = brand?.branding.productName
    document.title = productName ? `${category} | ${productName}` : category
  }, [category, brand?.branding.productName])

  const apiItems = useMemo(() => extractItems(data), [data])
  const cards = useMemo(
    () => buildRelCards(sortItems(apiItems, sort), new Set()),
    [apiItems, sort]
  )

  const pagination = data?.message?.pagination
  const totalRecords: number | undefined =
    typeof pagination?.total_records === "number"
      ? pagination.total_records
      : typeof data?.total_records === "number"
        ? data.total_records
        : undefined
  const totalPages =
    typeof totalRecords === "number" ? Math.max(1, Math.ceil(totalRecords / PAGE_SIZE)) : null
  const hasPrevPage = page > 1
  const hasNextPage =
    typeof pagination?.has_next_page === "boolean"
      ? pagination.has_next_page
      : totalPages !== null
        ? page < totalPages
        : apiItems.length >= PAGE_SIZE

  const updateUrl = (updates: { sort?: SortValue; page?: number }) => {
    const next = new URLSearchParams(searchParams.toString())
    if (updates.sort !== undefined) next.set("sort", updates.sort)
    if (updates.page !== undefined) {
      if (updates.page <= 1) next.delete("page")
      else next.set("page", String(updates.page))
    }
    const query = next.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  const handleSortChange = (value: string) => {
    if (!isSortValue(value)) return
    updateUrl({ sort: value, page: 1 })
  }

  const handleBackClick = () => router.back()
  const handlePreviousPage = () => updateUrl({ page: page - 1 })
  const handleNextPage = () => updateUrl({ page: page + 1 })
  const handleFirstPage = () => updateUrl({ page: 1 })
  const handleRetry = () => {
    void mutate()
  }

  const renderBody = () => {
    if (error) {
      return (
        <Card role="alert" className="border-destructive/20 bg-destructive/10 p-8 text-center">
          <p className="mb-4 text-destructive">Failed to load items in this category.</p>
          <Button type="button" variant="outline" onClick={handleRetry} aria-label="Retry loading items">
            Try again
          </Button>
        </Card>
      )
    }

    if (isLoading) {
      return (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>
      )
    }

    if (cards.length === 0) {
      return (
        <Card className="p-12 text-center">
          <PackageSearch className="mx-auto mb-4 h-16 w-16 text-muted-foreground opacity-50" aria-hidden="true" />
          <h2 className="mb-2 text-lg font-semibold">No items found</h2>
          <p className="mb-6 text-muted-foreground">
            {hasPrevPage ? "This page has no items." : `There are no items in ${category} yet.`}
          </p>
          {hasPrevPage ? (
            <Button type="button" variant="outline" onClick={handleFirstPage} aria-label="Go to first page">
              Go to first page
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href="/products">Browse all products</Link>
            </Button>
          )}
        </Card>
      )
    }

    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {cards.map((card) => (
          <ItemRelCard key={card.id} {...card} />
        ))}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={handleBackClick}
            aria-label="Go back"
            className="focus-brand flex items-center gap-1 rounded font-semibold text-[var(--brand)] hover:text-[var(--brand-hover)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
          <ChevronRight className="h-4 w-4 text-[color:var(--marketplace-muted)]" aria-hidden="true" />
          <Link href="/" className="focus-brand rounded text-[color:var(--marketplace-muted)] hover:text-[var(--brand)]">
            Home
          </Link>
          <ChevronRight className="h-4 w-4 text-[color:var(--marketplace-muted)]" aria-hidden="true" />
          <span aria-current="page" className="font-semibold text-[color:var(--marketplace-text)]">
            {category}
          </span>
        </nav>

        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-[color:var(--marketplace-text)]">{category}</h1>
            {typeof totalRecords === "number" && (
              <p className="text-sm text-[color:var(--marketplace-muted)]">
                {totalRecords} {totalRecords === 1 ? "item" : "items"}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span id="category-sort-label" className="text-sm font-semibold text-muted-foreground">
              Sort by
            </span>
            <Select value={sort} onValueChange={handleSortChange}>
              <SelectTrigger className="w-[190px] rounded-xl" aria-labelledby="category-sort-label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {renderBody()}

        {!isLoading && !error && cards.length > 0 && (
          <div className="mt-8 flex items-center justify-between gap-4">
            <Button
              type="button"
              variant="outline"
              onClick={handlePreviousPage}
              disabled={!hasPrevPage}
              aria-label="Previous page"
            >
              Previous
            </Button>
            <div className="text-sm text-muted-foreground">
              Page {page}
              {totalPages !== null ? ` of ${totalPages}` : ""}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleNextPage}
              disabled={!hasNextPage}
              aria-label="Next page"
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

const CategoryPage = () => (
  <Suspense fallback={null}>
    <CategoryPageContent />
  </Suspense>
)

export default CategoryPage
