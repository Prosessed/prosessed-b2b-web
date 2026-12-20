"use client"

import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl } from "@/lib/utils/image-url"
import type { CatalogBrandCount, CatalogFilters } from "@/features/products/all-products-types"
import {
  countActiveSidebarFilters,
  tagsEqual,
} from "@/features/products/all-products-url"
import { IconChevron, IconClose, IconGridAll } from "./icons"

export type CategoryOption = {
  value: string
  label: string
  image?: string
}

type SidebarProps = {
  filters: CatalogFilters
  categories: CategoryOption[]
  brands: CatalogBrandCount[]
  /** Tags that exist on at least one catalogue item — empty hides the Tags group */
  availableTags: string[]
  catsExpanded: boolean
  shut: Record<string, boolean>
  sideRef: React.RefObject<HTMLElement | null>
  onToggleGroup: (key: string) => void
  onToggleCatsExpanded: () => void
  onSelectCategory: (value: string | undefined) => void
  onChangeFilters: (patch: Partial<CatalogFilters>) => void
  onClearAll: () => void
  onCloseDrawer: () => void
}

const DISC_OPTS = [10, 20, 30, 40] as const
const NEWER_OPTS = [
  [30, "Last 30 days"],
  [90, "Last 90 days"],
] as const

export const AllProductsSidebar = ({
  filters,
  categories,
  brands,
  availableTags,
  catsExpanded,
  shut,
  sideRef,
  onToggleGroup,
  onToggleCatsExpanded,
  onSelectCategory,
  onChangeFilters,
  onClearAll,
  onCloseDrawer,
}: SidebarProps) => {
  const activeCount = countActiveSidebarFilters(filters)
  const visibleCats = catsExpanded ? categories : categories.slice(0, 7)
  const activeCat = filters.category
  const catsToShow =
    activeCat && !visibleCats.some((c) => c.value === activeCat)
      ? [...visibleCats, categories.find((c) => c.value === activeCat)!].filter(Boolean)
      : visibleCats

  const handleDiscClick = (v: number) => {
    onChangeFilters({ disc: filters.disc === v ? 0 : v })
  }

  const handleNewerClick = (v: number) => {
    onChangeFilters({ newer: filters.newer === v ? 0 : v })
  }

  const handleTagToggle = (v: string) => {
    const selected = filters.tags.some((t) => tagsEqual(t, v))
    const tags = selected
      ? filters.tags.filter((t) => !tagsEqual(t, v))
      : [...filters.tags, v]
    onChangeFilters({ tags })
  }

  const handleBrandToggle = (v: string) => {
    const next = filters.brands.includes(v)
      ? filters.brands.filter((b) => b !== v)
      : [...filters.brands, v]
    onChangeFilters({ brands: next })
  }

  const grp = (key: string, title: string, body: React.ReactNode) => (
    <section className={`ap-fg${shut[key] ? " shut" : ""}`}>
      <button
        type="button"
        className="ap-fgh"
        onClick={() => onToggleGroup(key)}
        aria-expanded={!shut[key]}
      >
        {title}
        <IconChevron />
      </button>
      <div className="ap-fgb">{body}</div>
    </section>
  )

  return (
    <aside className="ap-side" id="ap-side" aria-label="Filters" ref={sideRef as any}>
      <div className="ap-sh">
        <b>Filters</b>
        {activeCount > 0 && (
          <button type="button" className="ap-clr" onClick={onClearAll}>
            Clear all
          </button>
        )}
        <button
          type="button"
          className="ap-sx"
          aria-label="Close filters"
          onClick={onCloseDrawer}
        >
          <IconClose />
        </button>
      </div>

      <div className="ap-sbody">
        {grp(
          "cat",
          "Category",
          <>
            <button
              type="button"
              className={`ap-cat${!activeCat ? " on" : ""}`}
              onClick={() => onSelectCategory(undefined)}
            >
              <span className="ap-ci">
                <IconGridAll />
              </span>
              <span className="ap-nm">All Products</span>
            </button>
            {catsToShow.map((c) => {
              const src = getDisplayImageUrl(c.image, getApiBaseUrl())
              return (
                <button
                  key={c.value}
                  type="button"
                  className={`ap-cat${activeCat === c.value ? " on" : ""}`}
                  onClick={() => onSelectCategory(c.value)}
                >
                  <span className="ap-ci">
                    {src ? <img src={src} alt="" /> : <IconGridAll />}
                  </span>
                  <span className="ap-nm">{c.label}</span>
                </button>
              )
            })}
            {categories.length > 7 && (
              <button
                type="button"
                className={`ap-seemore${catsExpanded ? " up" : ""}`}
                onClick={onToggleCatsExpanded}
              >
                {catsExpanded ? "See less" : "See more"}
                <IconChevron />
              </button>
            )}
          </>
        )}

        {grp(
          "brand",
          "Brand",
          <div className="ap-blist">
            {brands.map((b) => {
              const on = filters.brands.includes(b.name)
              return (
                <label key={b.name} className={`ap-opt${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => handleBrandToggle(b.name)}
                  />
                  <span className="bn">{b.name}</span>
                  <em className="bc">{b.count}</em>
                </label>
              )
            })}
            {brands.length === 0 && (
              <div className="ap-opt" style={{ color: "var(--ap-muted)", cursor: "default" }}>
                No brands
              </div>
            )}
          </div>
        )}

        {grp(
          "disc",
          "Discount",
          DISC_OPTS.map((v) => {
            const on = filters.disc === v
            return (
              <label key={v} className={`ap-opt${on ? " on" : ""}`}>
                <input
                  type="radio"
                  name="ap-disc"
                  checked={on}
                  onClick={(e) => {
                    e.preventDefault()
                    handleDiscClick(v)
                  }}
                  onChange={() => {}}
                />
                <span>{v}% Off or more</span>
              </label>
            )
          })
        )}

        {grp(
          "newer",
          "New Arrivals",
          NEWER_OPTS.map(([v, label]) => {
            const on = filters.newer === v
            return (
              <label key={v} className={`ap-opt${on ? " on" : ""}`}>
                <input
                  type="radio"
                  name="ap-newer"
                  checked={on}
                  onClick={(e) => {
                    e.preventDefault()
                    handleNewerClick(v)
                  }}
                  onChange={() => {}}
                />
                <span>{label}</span>
              </label>
            )
          })
        )}

        {(availableTags.length > 0 || filters.tags.length > 0) &&
          grp(
            "tags",
            "Tags",
            (availableTags.length > 0 ? availableTags : filters.tags).map((v) => {
              const on = filters.tags.some((t) => tagsEqual(t, v))
              return (
                <label key={v} className={`ap-opt${on ? " on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => handleTagToggle(v)}
                  />
                  <span>{v}</span>
                </label>
              )
            })
          )}

        {grp(
          "so",
          "Schemes & offers",
          <>
            <label className={`ap-opt${filters.sch ? " on" : ""}`}>
              <input
                type="checkbox"
                checked={filters.sch}
                onChange={() => onChangeFilters({ sch: !filters.sch })}
              />
              <span>Items with a scheme</span>
            </label>
            <label className={`ap-opt${filters.off ? " on" : ""}`}>
              <input
                type="checkbox"
                checked={filters.off}
                onChange={() => onChangeFilters({ off: !filters.off })}
              />
              <span>Items with an offered item</span>
            </label>
          </>
        )}
      </div>
    </aside>
  )
}
