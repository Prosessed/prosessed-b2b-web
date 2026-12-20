"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
} from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  fetchCatalogueCardPage,
  useItems,
  useSearch,
  useWarehousesByCustomerBranch,
} from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import { useItemGroupTree } from "@/hooks/useItemGroupTree"
import {
  adaptBrandCounts,
  adaptCatalogProduct,
  applyClientCatalogFilters,
  collectAvailableTags,
  hasClientCatalogFilters,
  mergeSelectedTagsIntoProduct,
  productHasScheme,
  sortCatalogClient,
} from "@/features/products/all-products-adapter"
import type { CatalogFilters, CatalogProduct } from "@/features/products/all-products-types"
import {
  catalogFiltersToQuery,
  countActiveSidebarFilters,
  parseCatalogFiltersFromSearchParams,
  SCROLL_STORAGE_KEY,
} from "@/features/products/all-products-url"
import {
  AllProductCard,
  AllProductSkeleton,
} from "@/components/all-products/all-product-card"
import { AllProductsEmpty } from "@/components/all-products/all-products-empty"
import {
  AllProductsSidebar,
  type CategoryOption,
} from "@/components/all-products/all-products-sidebar"
import {
  IconFilter,
  IconNext,
  IconPrev,
} from "@/components/all-products/icons"
import "./all-products.css"

const PAGE_SIZE = 20
/** Same listing API — larger pages while a client filter needs the rest of the catalogue. */
const FILTER_FILL_PAGE_SIZE = 100
const FILTER_FILL_BATCH = 3
const FILTER_FILL_MAX_PAGES = 20

const listingRowsFromPayload = (data: any): any[] => {
  if (!data) return []
  const rows =
    data?.message?.items ||
    data?.message?.data ||
    data?.message?.item_list ||
    data?.items ||
    []
  return Array.isArray(rows) ? rows : []
}

const listingTotalFromPayload = (data: any): number | undefined => {
  const pagination = data?.message?.pagination || data?.pagination
  if (typeof pagination?.total_records === "number") return pagination.total_records
  if (typeof data?.total_records === "number") return data.total_records
  if (typeof data?.message?.total_records === "number") return data.message.total_records
  return undefined
}

const listingHasNextPage = (
  data: any,
  adaptedLength: number,
  page: number,
  pageSize: number
): boolean => {
  const pagination = data?.message?.pagination || data?.pagination
  if (typeof pagination?.has_next_page === "boolean") return pagination.has_next_page
  const total = listingTotalFromPayload(data)
  if (typeof total === "number") return page * pageSize < total
  return adaptedLength >= pageSize
}

const maxLoadedPage = (pages: Set<number>): number => {
  let max = 1
  for (const p of pages) {
    if (p > max) max = p
  }
  return max
}

const getLeafCategories = (tree: any[]): CategoryOption[] => {
  const out: CategoryOption[] = []
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      const kids = node.children
      if (kids && kids.length > 0) {
        walk(kids)
        continue
      }
      if (node.value && node.value !== "All Item Groups") {
        out.push({
          value: node.value,
          label: node.title || node.label || node.value,
          image: typeof node.image === "string" ? node.image : undefined,
        })
      }
    }
  }
  if (tree.length > 0 && tree[0].children) walk(tree[0].children)
  else walk(tree)
  return out
}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")

export default function ProductsPageInner() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, isLoading: authLoading } = useAuth()
  const filters = useMemo(
    () => parseCatalogFiltersFromSearchParams(searchParams),
    [searchParams]
  )

  const [page, setPage] = useState(1)
  /** Unfiltered adapted products from all loaded API pages */
  const [pool, setPool] = useState<CatalogProduct[]>([])
  const [apiTotal, setApiTotal] = useState(0)
  const [hasNext, setHasNext] = useState(true)
  const [brands, setBrands] = useState<{ name: string; count: number }[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [catsExpanded, setCatsExpanded] = useState(false)
  const [shut, setShut] = useState<Record<string, boolean>>({})
  const [isMobile, setIsMobile] = useState(false)

  const gridTopRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const sideRef = useRef<HTMLElement | null>(null)
  const filtersBtnRef = useRef<HTMLButtonElement>(null)
  const requestGen = useRef(0)
  const loadedPages = useRef<Set<number>>(new Set())
  const loadingMoreLock = useRef(false)
  const serverKeyRef = useRef("")
  const restoringScroll = useRef(false)
  /** True after the current serverKey's first catalogue page is written into pool */
  const [poolHydrated, setPoolHydrated] = useState(false)
  const [filterFillActive, setFilterFillActive] = useState(false)

  const { data: categoryTree } = useItemGroupTree(false)
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const warehouseRef = useRef("")
  warehouseRef.current =
    user?.defaultWarehouse || warehousesData?.default_warehouse || ""
  const apiTotalRef = useRef(0)
  apiTotalRef.current = apiTotal
  const categories = useMemo(
    () => getLeafCategories(categoryTree || []),
    [categoryTree]
  )

  const resolvedCategory = useMemo(() => {
    if (!filters.category) return undefined
    if (categories.some((c) => c.value === filters.category)) return filters.category
    const normalized = slugify(filters.category)
    return (
      categories.find((c) => slugify(c.value) === normalized || slugify(c.label) === normalized)
        ?.value || filters.category
    )
  }, [filters.category, categories])

  const isSearch = filters.q.length >= 2

  /**
   * Server-backed query — exclude sort (price/name are client-side; sortByQty is stock).
   * Including sort here + keepPreviousData caused infinite skeletons when returning to Recommended.
   */
  const serverKey = useMemo(
    () =>
      JSON.stringify({
        c: resolvedCategory || "",
        b: [...filters.brands].sort(),
        q: filters.q,
      }),
    [resolvedCategory, filters.brands, filters.q]
  )

  // Until the reset effect runs, force page 1 so we never fetch the wrong page
  const requestPage = serverKeyRef.current === serverKey ? page : 1

  const {
    data: itemsData,
    isLoading: itemsLoading,
    isValidating: itemsValidating,
    error: itemsError,
    mutate: mutateItems,
  } = useItems({
    item_group: !isSearch ? resolvedCategory : undefined,
    page: !isSearch ? requestPage : undefined,
    page_size: !isSearch ? PAGE_SIZE : undefined,
    filterByBrand:
      !isSearch && filters.brands.length > 0 ? filters.brands : undefined,
    enabled: !isSearch,
  })

  const {
    data: searchData,
    isLoading: searchLoading,
    isValidating: searchValidating,
    error: searchError,
    mutate: mutateSearch,
  } = useSearch(isSearch ? filters.q : "", requestPage, PAGE_SIZE)

  const isLoading = isSearch ? searchLoading : itemsLoading
  const isValidating = isSearch ? searchValidating : itemsValidating
  const error = isSearch ? searchError : itemsError

  const rawPageItems = useMemo(() => {
    if (isSearch) return searchData?.items || searchData?.message?.items || []
    return (
      itemsData?.message?.items ||
      itemsData?.message?.data ||
      itemsData?.message?.item_list ||
      itemsData?.items ||
      []
    )
  }, [isSearch, searchData, itemsData])

  const pagination = isSearch
    ? searchData?.pagination || searchData?.message?.pagination
    : itemsData?.message?.pagination

  const brandsRaw = isSearch
    ? searchData?.brands || searchData?.message?.brands
    : itemsData?.message?.brands

  /** Instant client-side filters (incl. tags) — do not refetch / clear pool */
  const clientFilterState = useMemo(
    () => ({
      disc: filters.disc,
      newer: filters.newer,
      tags: filters.tags,
      top: filters.top,
      sch: filters.sch,
      off: filters.off,
    }),
    [
      filters.disc,
      filters.newer,
      filters.tags,
      filters.top,
      filters.sch,
      filters.off,
    ]
  )
  const hasInstantClientFilters = hasClientCatalogFilters(clientFilterState)
  const newerFilterHasDates = useMemo(
    () => pool.some((p) => Boolean(p.addedDate)),
    [pool]
  )
  /** Listing has no creation dates, so a newer-only filter must not scan every page. */
  const clientFiltersNeedCatalogueScan = useMemo(() => {
    if (!hasInstantClientFilters) return false
    const onlyNewer =
      Boolean(filters.newer) &&
      !filters.disc &&
      filters.tags.length === 0 &&
      !filters.top &&
      !filters.sch &&
      !filters.off
    if (onlyNewer && poolHydrated && !newerFilterHasDates) return false
    return true
  }, [
    hasInstantClientFilters,
    filters.newer,
    filters.disc,
    filters.tags.length,
    filters.top,
    filters.sch,
    filters.off,
    poolHydrated,
    newerFilterHasDates,
  ])

  const scrollKey = useMemo(
    () => JSON.stringify({ serverKey, clientFilterState }),
    [serverKey, clientFilterState]
  )

  // Scroll grid to top when client filters change (pool kept)
  const clientKeyRef = useRef("")
  useEffect(() => {
    const key = JSON.stringify(clientFilterState)
    if (clientKeyRef.current === key) return
    const isFirst = clientKeyRef.current === ""
    clientKeyRef.current = key
    if (isFirst || restoringScroll.current) return
    gridTopRef.current?.scrollIntoView({ block: "start" })
  }, [clientFilterState])

  // Append each catalogue API page into the unfiltered pool.
  // useLayoutEffect: reset + commit before paint so keepPreviousData cannot
  // lock a stale page and leave Recommended spinning forever.
  useLayoutEffect(() => {
    if (serverKeyRef.current !== serverKey) {
      serverKeyRef.current = serverKey
      requestGen.current += 1
      loadedPages.current = new Set()
      loadingMoreLock.current = false
      setPage(1)
      setPool([])
      setPoolHydrated(false)
      setFilterFillActive(false)
      setHasNext(true)
      setApiTotal(0)
      if (!restoringScroll.current) {
        gridTopRef.current?.scrollIntoView({ block: "start" })
      }
      return
    }

    if (loadedPages.current.has(requestPage)) return
    // Skip stale keepPreviousData while the new key is still fetching
    if (isLoading || (isValidating && !loadedPages.current.has(requestPage))) return
    // Auth / SWR key not ready yet — do not treat "no data" as an empty page 1
    if (authLoading || !user) return
    const pagePayload = isSearch ? searchData : itemsData
    if (pagePayload == null) return

    const gen = requestGen.current
    const adapted = (Array.isArray(rawPageItems) ? rawPageItems : []).map(
      adaptCatalogProduct
    )

    const nextFlag =
      typeof pagination?.has_next_page === "boolean"
        ? pagination.has_next_page
        : adapted.length >= PAGE_SIZE

    const totalCandidate = isSearch
      ? searchData?.total_records
      : itemsData?.total_records
    const totalFromApi =
      typeof pagination?.total_records === "number"
        ? pagination.total_records
        : typeof totalCandidate === "number"
          ? Number(totalCandidate)
          : undefined

    if (gen !== requestGen.current) return

    loadedPages.current.add(requestPage)
    loadingMoreLock.current = false
    setPool((prev) => {
      if (requestPage === 1) return adapted
      const seen = new Set(prev.map((p) => p.id))
      const merged = [...prev]
      for (const row of adapted) {
        if (seen.has(row.id)) continue
        seen.add(row.id)
        merged.push(row)
      }
      return merged
    })
    setPoolHydrated(true)
    if (typeof totalFromApi === "number") setApiTotal(totalFromApi)
    else if (requestPage === 1) setApiTotal(adapted.length)
    setHasNext(nextFlag)

    const nextBrands = adaptBrandCounts(brandsRaw)
    if (nextBrands.length > 0) setBrands(nextBrands)
  }, [
    serverKey,
    isLoading,
    isValidating,
    authLoading,
    user,
    rawPageItems,
    requestPage,
    pagination,
    isSearch,
    searchData,
    itemsData,
    brandsRaw,
  ])

  // Client filters only see loaded rows — fetch remaining listing pages in parallel.
  useEffect(() => {
    if (isSearch || !user || !poolHydrated || !clientFiltersNeedCatalogueScan) {
      setFilterFillActive(false)
      if (poolHydrated && loadedPages.current.size > 0) {
        setPage((p) => Math.max(p, maxLoadedPage(loadedPages.current)))
      }
      return
    }
    if (!hasNext) {
      setFilterFillActive(false)
      setPage((p) => Math.max(p, maxLoadedPage(loadedPages.current)))
      return
    }

    let cancelled = false
    const gen = requestGen.current
    setFilterFillActive(true)

    const run = async () => {
      try {
        let nextFillPage = 1
        while (!cancelled && gen === requestGen.current) {
          const knownTotal = apiTotalRef.current
          const totalPages =
            knownTotal > 0
              ? Math.min(
                  FILTER_FILL_MAX_PAGES,
                  Math.max(1, Math.ceil(knownTotal / FILTER_FILL_PAGE_SIZE))
                )
              : FILTER_FILL_MAX_PAGES

          if (nextFillPage > totalPages) {
            setHasNext(false)
            break
          }

          const batch: number[] = []
          for (
            let p = nextFillPage;
            p <= totalPages && batch.length < FILTER_FILL_BATCH;
            p += 1
          ) {
            batch.push(p)
          }
          if (batch.length === 0) {
            setHasNext(false)
            break
          }

          const results = await Promise.all(
            batch.map(async (pageNum) => {
              const data = await fetchCatalogueCardPage({
                customerId: user.customerId,
                companyName: user.companyName,
                warehouse: warehouseRef.current,
                page: pageNum,
                page_size: FILTER_FILL_PAGE_SIZE,
                item_group: resolvedCategory,
                filterByBrand:
                  filters.brands.length > 0 ? filters.brands : undefined,
              })
              return { pageNum, data }
            })
          )

          if (cancelled || gen !== requestGen.current) return

          results.sort((a, b) => a.pageNum - b.pageNum)
          const freshRows: CatalogProduct[] = []
          let nextFlag = true
          let totalFromApi: number | undefined

          for (const { pageNum, data } of results) {
            const adapted = listingRowsFromPayload(data).map(adaptCatalogProduct)
            freshRows.push(...adapted)
            nextFlag = listingHasNextPage(
              data,
              adapted.length,
              pageNum,
              FILTER_FILL_PAGE_SIZE
            )
            const total = listingTotalFromPayload(data)
            if (typeof total === "number") totalFromApi = total
            if (adapted.length === 0) nextFlag = false
          }
          nextFillPage += batch.length

          if (freshRows.length > 0) {
            setPool((prev) => {
              const seen = new Set(prev.map((row) => row.id))
              const merged = [...prev]
              for (const row of freshRows) {
                if (seen.has(row.id)) continue
                seen.add(row.id)
                merged.push(row)
              }
              return merged
            })
          }
          if (typeof totalFromApi === "number") setApiTotal(totalFromApi)
          setHasNext(nextFlag)

          const nextBrands = adaptBrandCounts(
            results[results.length - 1]?.data?.message?.brands
          )
          if (nextBrands.length > 0) setBrands(nextBrands)

          if (!nextFlag) break
        }

        if (!cancelled && gen === requestGen.current) {
          setPool((prev) => {
            const covered = Math.max(1, Math.ceil(prev.length / PAGE_SIZE))
            for (let p = 1; p <= covered; p += 1) loadedPages.current.add(p)
            return prev
          })
        }
      } catch {
        loadingMoreLock.current = false
      } finally {
        if (!cancelled && gen === requestGen.current) {
          setFilterFillActive(false)
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [
    isSearch,
    user,
    poolHydrated,
    clientFiltersNeedCatalogueScan,
    hasNext,
    resolvedCategory,
    filters.brands,
    serverKey,
  ])

  // Persist discovered tags so the Tags group never vanishes while a tag is selected
  const knownTagsRef = useRef<string[]>([])
  const availableTags = useMemo(() => {
    const discovered = collectAvailableTags(pool)
    const byKey = new Map<string, string>()
    for (const t of [...knownTagsRef.current, ...discovered, ...filters.tags]) {
      const key = t.trim().toLowerCase()
      if (!key) continue
      if (!byKey.has(key)) byKey.set(key, t.trim())
    }
    const merged = [...byKey.values()].sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    )
    knownTagsRef.current = merged
    return merged
  }, [pool, filters.tags])

  const showTopSellingToggle = useMemo(
    () => pool.some((p) => p.isTopSeller),
    [pool]
  )

  const pushFilters = useCallback(
    (next: CatalogFilters) => {
      const qs = catalogFiltersToQuery(next).toString()
      router.replace(qs ? `/products?${qs}` : "/products", { scroll: false })
    },
    [router]
  )

  const items = useMemo(() => {
    // Listing-only: price, tags, schemes, top/sold come from the catalogue payload.
    let list = pool.map((row) =>
      productHasScheme(row) ? { ...row, hasScheme: true } : row
    )
    // Listing API may omit top-seller flags — ignore that checkbox until a row has it.
    const filterState = showTopSellingToggle
      ? clientFilterState
      : { ...clientFilterState, top: false }
    list = applyClientCatalogFilters(list, filterState)

    if (filters.tags.length > 0) {
      list = list.map((row) => mergeSelectedTagsIntoProduct(row, filters.tags))
    }

    if (filters.sort === "pa" || filters.sort === "pd" || filters.sort === "na") {
      list = sortCatalogClient(list, filters.sort)
    }
    return list
  }, [pool, clientFilterState, filters.sort, filters.tags, showTopSellingToggle])

  const handleChangeFilters = useCallback(
    (patch: Partial<CatalogFilters>) => {
      pushFilters({ ...filters, ...patch })
    },
    [filters, pushFilters]
  )

  const handleClearAll = useCallback(() => {
    pushFilters({
      ...filters,
      brands: [],
      disc: 0,
      newer: 0,
      tags: [],
      top: false,
      sch: false,
      off: false,
    })
  }, [filters, pushFilters])

  const handleSelectCategory = useCallback(
    (value: string | undefined) => {
      pushFilters({ ...filters, category: value })
      if (isMobile) {
        setDrawerOpen(false)
        filtersBtnRef.current?.focus()
      }
    },
    [filters, pushFilters, isMobile]
  )

  const handleSortChange = (e: ChangeEvent<HTMLSelectElement>) => {
    handleChangeFilters({ sort: e.target.value as CatalogFilters["sort"] })
  }

  const handleColsChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const n = Number(e.target.value)
    if (n === 2 || n === 3 || n === 4) handleChangeFilters({ cols: n })
  }

  const handleToggleSidebar = () => {
    if (isMobile) {
      setDrawerOpen((v) => {
        const next = !v
        if (next) {
          queueMicrotask(() => {
            sideRef.current?.querySelector<HTMLElement>("button, input")?.focus()
          })
        } else {
          filtersBtnRef.current?.focus()
        }
        return next
      })
      return
    }
    setSidebarOpen((v) => !v)
  }

  const handleCloseDrawer = () => {
    setDrawerOpen(false)
    filtersBtnRef.current?.focus()
  }

  // Viewport + Esc for drawer
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)")
    const sync = () => {
      setIsMobile(mq.matches)
      if (!mq.matches) setDrawerOpen(false)
    }
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleCloseDrawer()
    }
    document.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [drawerOpen])

  // Infinite scroll — next listing/search page only (no extra catalogue APIs)
  useEffect(() => {
    const el = moreRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting)
        if (!hit) return
        if (loadingMoreLock.current) return
        if (isLoading || isValidating) return
        if (!hasNext) return
        if (clientFiltersNeedCatalogueScan && filterFillActive) return
        if (
          loadedPages.current.has(requestPage) &&
          (items.length > 0 || pool.length > 0)
        ) {
          loadingMoreLock.current = true
          setPage((p) => Math.max(p, requestPage) + 1)
        }
      },
      { rootMargin: "240px 0px" }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [
    isLoading,
    isValidating,
    hasNext,
    requestPage,
    items.length,
    pool.length,
    clientFiltersNeedCatalogueScan,
    filterFillActive,
  ])

  // Scroll restore when returning from item detail
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SCROLL_STORAGE_KEY)
      if (!raw) return
      const { y, key } = JSON.parse(raw) as { y: number; key: string }
      if (key !== scrollKey) return
      restoringScroll.current = true
      requestAnimationFrame(() => {
        window.scrollTo(0, y)
        restoringScroll.current = false
        sessionStorage.removeItem(SCROLL_STORAGE_KEY)
      })
    } catch {
      /* ignore */
    }
  }, [scrollKey])

  const handleNavigateToItem = () => {
    try {
      sessionStorage.setItem(
        SCROLL_STORAGE_KEY,
        JSON.stringify({ y: window.scrollY, key: scrollKey })
      )
    } catch {
      /* ignore */
    }
  }

  const handleRetry = () => {
    loadedPages.current.delete(page)
    loadingMoreLock.current = false
    if (isSearch) mutateSearch()
    else mutateItems()
  }

  // Unlock infinite-scroll if a page request failed
  useEffect(() => {
    if (error) loadingMoreLock.current = false
  }, [error])

  const activeFilterCount = countActiveSidebarFilters(filters)
  const shown = items.length
  const displayTotal = clientFiltersNeedCatalogueScan ? shown : apiTotal || shown
  const cataloguePayload = isSearch ? searchData : itemsData
  // Session / fetch / pool not hydrated yet — skeletons only, never empty flash
  const waitingForCatalogue =
    !error &&
    items.length === 0 &&
    (authLoading ||
      !user ||
      isLoading ||
      cataloguePayload == null ||
      !poolHydrated)
  const showInitialSkeleton = waitingForCatalogue && !error
  const filterSearching =
    hasInstantClientFilters &&
    items.length === 0 &&
    pool.length > 0 &&
    (hasNext || isLoading || isValidating || filterFillActive) &&
    !showInitialSkeleton
  const showMoreSkeleton =
    filterSearching ||
    ((isLoading || isValidating) &&
      hasNext &&
      pool.length > 0 &&
      shown > 0 &&
      !showInitialSkeleton)
  const clientFilterEmptiedPool =
    hasInstantClientFilters &&
    !hasNext &&
    !filterFillActive &&
    pool.length > 0 &&
    items.length === 0 &&
    !isLoading &&
    !isValidating
  const catalogueResolvedEmpty =
    poolHydrated && !isLoading && pool.length === 0 && items.length === 0
  const showEmpty =
    !error &&
    !showInitialSkeleton &&
    !waitingForCatalogue &&
    !filterSearching &&
    items.length === 0 &&
    (clientFilterEmptiedPool || catalogueResolvedEmpty)
  const reachedEnd =
    !hasNext &&
    !filterFillActive &&
    items.length > 0 &&
    !isLoading &&
    !isValidating

  const bodyClass = [
    "ap-body",
    !sidebarOpen && !isMobile ? "collapsed" : "",
    drawerOpen ? "drawer" : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <div className="ap mx-auto w-full max-w-[1240px] min-w-0">
      <div className={bodyClass}>
        <AllProductsSidebar
          filters={{ ...filters, category: resolvedCategory }}
          categories={categories}
          brands={brands}
          availableTags={availableTags}
          catsExpanded={catsExpanded}
          shut={shut}
          sideRef={sideRef}
          onToggleGroup={(k) => setShut((s) => ({ ...s, [k]: !s[k] }))}
          onToggleCatsExpanded={() => setCatsExpanded((v) => !v)}
          onSelectCategory={handleSelectCategory}
          onChangeFilters={handleChangeFilters}
          onClearAll={handleClearAll}
          onCloseDrawer={handleCloseDrawer}
        />
        <button
          type="button"
          className="ap-scrim"
          aria-label="Close filters"
          tabIndex={drawerOpen ? 0 : -1}
          onClick={handleCloseDrawer}
        />

        <main>
          <div className="ap-head" ref={gridTopRef}>
            <div className="ap-ttl">
              <button
                type="button"
                className="ap-tgl"
                id="ap-tgl"
                ref={filtersBtnRef}
                aria-label={
                  isMobile
                    ? "Filters"
                    : sidebarOpen
                      ? "Hide filters"
                      : "Show filters"
                }
                title={
                  isMobile
                    ? "Filters"
                    : sidebarOpen
                      ? "Hide filters"
                      : "Show filters"
                }
                onClick={handleToggleSidebar}
              >
                <span className="td">{sidebarOpen ? <IconPrev /> : <IconNext />}</span>
                <span className="tm">
                  <IconFilter />
                  <span className="tl">Filters</span>
                  <i className="bd">{activeFilterCount || ""}</i>
                </span>
              </button>
              <div>
                <h1>All Products</h1>
                <div className="ap-count" aria-live="polite">
                  {showInitialSkeleton
                    ? "Loading…"
                    : `Showing ${shown.toLocaleString("en-AU")} of ${displayTotal.toLocaleString("en-AU")} items`}
                </div>
              </div>
            </div>

            <div className="ap-tools">
              {showTopSellingToggle ? (
                <label
                  className={`ap-tool ap-tool-check${filters.top ? " on" : ""}`}
                  htmlFor="ap-top-selling"
                >
                  <input
                    id="ap-top-selling"
                    type="checkbox"
                    checked={filters.top}
                    onChange={() =>
                      handleChangeFilters({ top: !filters.top })
                    }
                    aria-label="Show top selling items"
                  />
                  <span>Top selling</span>
                </label>
              ) : null}
              <div className="ap-tool">
                <label htmlFor="ap-sort">SORT</label>
                <select
                  id="ap-sort"
                  value={filters.sort}
                  onChange={handleSortChange}
                  aria-label="Sort products"
                >
                  <option value="rec">Recommended</option>
                  <option value="pa">Price: low to high</option>
                  <option value="pd">Price: high to low</option>
                  <option value="na">Name: A to Z</option>
                </select>
              </div>
              <div className="ap-tool cols" id="ap-colsBox">
                <select
                  id="ap-colsSel"
                  aria-label="Products per row"
                  value={filters.cols}
                  onChange={handleColsChange}
                >
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                </select>
                <label htmlFor="ap-colsSel">per row</label>
              </div>
            </div>
          </div>

          <div
            className={`ap-grid${showEmpty ? " is-empty" : ""}`}
            style={{ ["--cols" as string]: String(filters.cols) } as CSSProperties}
          >
            {error && items.length === 0 && (
              <div className="ap-error">
                <p>Could not load products.</p>
                <button type="button" onClick={handleRetry}>
                  Retry
                </button>
              </div>
            )}

            {showEmpty && (
              <AllProductsEmpty variant={isSearch ? "search" : "filters"} />
            )}

            {showInitialSkeleton &&
              Array.from({ length: Math.min(filters.cols * 2, 8) }).map((_, i) => (
                <AllProductSkeleton key={`sk-i-${i}`} />
              ))}

            {items.map((p) => (
              <AllProductCard
                key={p.id}
                product={p}
                onNavigate={handleNavigateToItem}
              />
            ))}

            {showMoreSkeleton &&
              Array.from({ length: Math.min(filters.cols * 2, 8) }).map((_, i) => (
                <AllProductSkeleton key={`sk-m-${i}`} />
              ))}
          </div>

          <div className="ap-more" ref={moreRef}>
            {(showMoreSkeleton || (filterFillActive && hasNext)) && (
              <>
                <div className="ap-spin" aria-hidden />
                <span>
                  {filterSearching
                    ? "Looking for matching products..."
                    : "Loading more products..."}
                </span>
              </>
            )}
            {reachedEnd && (
              <span>
                You&apos;ve reached the end · {displayTotal.toLocaleString("en-AU")}{" "}
                items
              </span>
            )}
            {error && items.length > 0 && (
              <button type="button" className="ap-add" style={{ width: "auto", padding: "0 16px" }} onClick={handleRetry}>
                Retry
              </button>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
