"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl } from "@/lib/utils/image-url"
import type { CatalogBrandCount, CatalogFilters } from "@/features/products/all-products-types"
import {
  countActiveSidebarFilters,
  tagsEqual,
} from "@/features/products/all-products-url"
import { IconChevron, IconChevronRight, IconClose, IconGridAll } from "./icons"

export type CategoryOption = {
  value: string
  label: string
  image?: string
  children?: CategoryOption[]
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

const findCategoryPath = (
  nodes: CategoryOption[],
  value: string,
  trail: CategoryOption[] = []
): CategoryOption[] | null => {
  for (const node of nodes) {
    const nextTrail = [...trail, node]
    if (node.value === value) return nextTrail
    if (node.children?.length) {
      const found = findCategoryPath(node.children, value, nextTrail)
      if (found) return found
    }
  }
  return null
}

const CategoryAvatar = ({
  label,
  image,
  compact = false,
}: {
  label: string
  image?: string
  compact?: boolean
}) => {
  const src = getDisplayImageUrl(image, getApiBaseUrl())
  const [failed, setFailed] = useState(false)
  const letter = label.trim().charAt(0).toUpperCase() || "?"

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return (
      <span className={`ap-ci${compact ? " sm" : ""}`} aria-hidden>
        {letter}
      </span>
    )
  }

  return (
    <span className={`ap-ci${compact ? " sm" : ""}`}>
      <img src={src} alt="" onError={() => setFailed(true)} />
    </span>
  )
}

const DISC_OPTS = [10, 20, 30, 40] as const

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
  const activeCat = filters.category
  const [openParents, setOpenParents] = useState<Record<string, boolean>>({})
  const selectedPath = useMemo(
    () => (activeCat ? findCategoryPath(categories, activeCat) : null),
    [activeCat, categories]
  )
  const pathLabel = selectedPath?.map((node) => node.label).join(" › ") || "All Products"
  const visibleCats = catsExpanded ? categories : categories.slice(0, 7)
  const activeParent = selectedPath?.[0]
  const catsToShow =
    activeParent && !visibleCats.some((category) => category.value === activeParent.value)
      ? [...visibleCats, activeParent]
      : visibleCats

  useEffect(() => {
    if (!selectedPath || selectedPath.length < 2) return
    setOpenParents((current) => {
      let changed = false
      const next = { ...current }
      for (const node of selectedPath.slice(0, -1)) {
        if (next[node.value]) continue
        next[node.value] = true
        changed = true
      }
      return changed ? next : current
    })
  }, [selectedPath])

  const handleToggleParent = (value: string) => {
    setOpenParents((current) => ({ ...current, [value]: !current[value] }))
  }

  const handleDiscClick = (v: number) => {
    onChangeFilters({ disc: filters.disc === v ? 0 : v })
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

      <div className="ap-sbody" data-lenis-prevent>
        {grp(
          "cat",
          "Category",
          <>
            {selectedPath ? (
              <p className="ap-cat-path" aria-live="polite">
                {pathLabel}
              </p>
            ) : null}
            <div className={`ap-cat-row${!activeCat ? " on" : ""}`}>
              <button
                type="button"
                className="ap-cat"
                onClick={() => onSelectCategory(undefined)}
                aria-current={!activeCat ? "true" : undefined}
              >
                <span className="ap-ci">
                  <IconGridAll />
                </span>
                <span className="ap-nm">All Products</span>
              </button>
            </div>
            {catsToShow.map((category) => {
              const hasChildren = Boolean(category.children?.length)
              const isOpen = Boolean(openParents[category.value])
              const isActive = activeCat === category.value
              return (
                <div key={category.value} className="ap-cat-group">
                  <div className={`ap-cat-row${isActive ? " on" : ""}`}>
                    <button
                      type="button"
                      className="ap-cat"
                      onClick={() => onSelectCategory(category.value)}
                      aria-current={isActive ? "true" : undefined}
                    >
                      <CategoryAvatar label={category.label} image={category.image} />
                      <span className="ap-nm">{category.label}</span>
                    </button>
                    {hasChildren ? (
                      <button
                        type="button"
                        className="ap-cat-arrow"
                        aria-expanded={isOpen}
                        aria-label={`Sub-groups of ${category.label}`}
                        onClick={() => handleToggleParent(category.value)}
                      >
                        <IconChevronRight />
                      </button>
                    ) : null}
                  </div>
                  {hasChildren && isOpen ? (
                    <div className="ap-kids">
                      {category.children?.map((child) => {
                        const childActive = activeCat === child.value
                        return (
                          <div
                            key={child.value}
                            className={`ap-cat-row ap-cat-kid${childActive ? " on" : ""}`}
                          >
                            <button
                              type="button"
                              className="ap-cat"
                              onClick={() => onSelectCategory(child.value)}
                              aria-current={childActive ? "true" : undefined}
                            >
                              <CategoryAvatar
                                label={child.label}
                                image={child.image}
                                compact
                              />
                              <span className="ap-nm">{child.label}</span>
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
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
          <div className="ap-blist" data-lenis-prevent>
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
          <Link href="/new-arrivals" className="ap-opt">
            Last 2 months
          </Link>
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
