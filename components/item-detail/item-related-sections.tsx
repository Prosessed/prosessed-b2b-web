"use client"

import { useEffect, useMemo, useState } from "react"
import { RelatedProductsCarousel } from "@/components/item-detail/related-products-carousel"
import {
  useItemNameMatches,
  useItems,
  useMostBoughtItems,
  useSearch,
} from "@/lib/api/hooks"
import { normalizeItemCode } from "@/lib/cart/utils"
import {
  applyBoughtBeforeToCards,
  buildBoughtBeforeByCode,
  buildRelCards,
  buildSimilarSearchTerms,
  extractItems,
  mergeRelatedApiItems,
} from "@/lib/item-detail/related-items"

type ItemRelatedSectionsProps = {
  currentItemCode: string
  itemName: string
  /** `item_group` of the current item. Category section is skipped when null. */
  category: string | null
}

const CATEGORY_PAGE_SIZE = 24
/** Commerce search page — kept modest; Item get_list fills recall. */
const SIMILAR_FETCH_SIZE = 24
/** Match ERP Item list breadth without paging storms. */
const SIMILAR_ITEM_LIST_SIZE = 40

/**
 * Similar = name matches minus the open SKU.
 * Sources (max 2 extra calls, heavily deduped):
 * 1) search_items — catalogue prices/images
 * 2) Item get_list by name — same recall as ERP Item list (e.g. all "Amul*")
 * Overlap with "More from {group}" is OK; fresh SKUs are ordered first.
 *
 * When the first keyword only matches the open SKU (or 417 empties the feed),
 * we advance through fallback terms so Similar does not randomly disappear.
 */
export const ItemRelatedSections = ({
  currentItemCode,
  itemName,
  category,
}: ItemRelatedSectionsProps) => {
  const currentCode = normalizeItemCode(currentItemCode)

  const similarTerms = useMemo(
    () =>
      buildSimilarSearchTerms(itemName, {
        category,
        itemCode: currentItemCode,
      }),
    [itemName, category, currentItemCode]
  )

  const [termIndex, setTermIndex] = useState(0)

  // Reset fallback cursor whenever the open product changes
  useEffect(() => {
    setTermIndex(0)
  }, [currentItemCode, itemName])

  const activeTerm = similarTerms[termIndex] || similarTerms[0] || ""

  const { data: boughtData } = useMostBoughtItems({
    page_size: 80,
    time_frame: "6 months",
    inStockOnly: false,
  })

  const {
    data: categoryData,
    isLoading: isCategoryLoading,
    isValidating: isCategoryValidating,
    error: categoryError,
  } = useItems({
    item_group: category ?? undefined,
    page_size: CATEGORY_PAGE_SIZE,
    inStockOnly: false,
    enabled: Boolean(category),
  })

  const {
    data: primarySimilarData,
    isLoading: isPrimarySimilarLoading,
    isValidating: isPrimarySimilarValidating,
    error: primarySimilarError,
  } = useSearch(activeTerm, 1, SIMILAR_FETCH_SIZE, { inStockOnly: false })

  // Stagger Item get_list until search settles — avoids PDP 417 storms with pricing get_list
  const searchSettled =
    Boolean(activeTerm) &&
    !isPrimarySimilarLoading &&
    !isPrimarySimilarValidating

  const {
    data: itemNameMatchData,
    isLoading: isItemNameLoading,
    isValidating: isItemNameValidating,
    error: itemNameError,
  } = useItemNameMatches(
    searchSettled ? activeTerm : "",
    SIMILAR_ITEM_LIST_SIZE
  )

  const boughtByCode = useMemo(
    () => buildBoughtBeforeByCode(extractItems(boughtData)),
    [boughtData]
  )

  const categoryCards = useMemo(() => {
    const cards = buildRelCards(extractItems(categoryData), new Set([currentCode]))
    return applyBoughtBeforeToCards(cards, boughtByCode)
  }, [categoryData, currentCode, boughtByCode])

  const isCategoryPending =
    Boolean(category) && (isCategoryLoading || isCategoryValidating)

  // Keep "More from {group}" while loading/validating — don't drop the block on empty flash
  const showCategorySection =
    Boolean(category) &&
    (isCategoryPending || categoryCards.length > 0 || Boolean(categoryError))

  const primarySimilarRaw = useMemo(
    () => extractItems(primarySimilarData),
    [primarySimilarData]
  )

  const itemNameMatchRaw = useMemo(
    () => extractItems(itemNameMatchData),
    [itemNameMatchData]
  )

  const nameLookupSettled =
    searchSettled &&
    !isItemNameLoading &&
    !isItemNameValidating &&
    (itemNameMatchData !== undefined || Boolean(itemNameError))

  /** Merge catalogue search + Item list; exclude only the open SKU. */
  const primarySimilarCards = useMemo(() => {
    const merged = mergeRelatedApiItems(primarySimilarRaw, itemNameMatchRaw)
    const cards = buildRelCards(merged, new Set([currentCode]))
    if (cards.length === 0 || categoryCards.length === 0) return cards
    const inCategory = new Set(
      categoryCards.map((card) => normalizeItemCode(card.id))
    )
    const fresh = cards.filter((card) => !inCategory.has(normalizeItemCode(card.id)))
    const overlap = cards.filter((card) => inCategory.has(normalizeItemCode(card.id)))
    return [...fresh, ...overlap]
  }, [primarySimilarRaw, itemNameMatchRaw, currentCode, categoryCards])

  // Primary keyword only matched this SKU (or failed) → try the next term
  useEffect(() => {
    if (!nameLookupSettled) return
    if (primarySimilarCards.length > 0) return
    if (termIndex >= similarTerms.length - 1) return
    setTermIndex((i) => i + 1)
  }, [
    nameLookupSettled,
    primarySimilarCards.length,
    termIndex,
    similarTerms.length,
  ])

  const similarCards = useMemo(
    () =>
      applyBoughtBeforeToCards(primarySimilarCards, boughtByCode).slice(
        0,
        CATEGORY_PAGE_SIZE
      ),
    [primarySimilarCards, boughtByCode]
  )

  const tryingFallback =
    primarySimilarCards.length === 0 && termIndex < similarTerms.length - 1

  // Keep skeleton until Item list finishes — otherwise search's 3–4 cards look "final"
  const isSimilarLoading =
    Boolean(activeTerm) &&
    (tryingFallback ||
      isPrimarySimilarLoading ||
      isPrimarySimilarValidating ||
      !searchSettled ||
      isItemNameLoading ||
      isItemNameValidating ||
      (itemNameMatchData === undefined && !itemNameError))

  const similarHasError =
    Boolean(primarySimilarError) &&
    Boolean(itemNameError) &&
    similarCards.length === 0 &&
    !tryingFallback &&
    termIndex >= similarTerms.length - 1

  const showSimilarSection =
    Boolean(activeTerm) &&
    (isSimilarLoading || similarCards.length > 0 || similarHasError)

  if (!showCategorySection && !showSimilarSection) {
    return null
  }

  return (
    <div className="rel-wrap">
      <div className="rel" aria-label="Related products">
        {showCategorySection ? (
          <RelatedProductsCarousel
            title={`More from ${category}`}
            subtitle="Items from the same item group"
            titleHref={`/category/${encodeURIComponent(category || "")}`}
            items={categoryCards}
            isLoading={isCategoryPending}
            isError={Boolean(categoryError) && categoryCards.length === 0}
          />
        ) : null}

        {showSimilarSection ? (
          <RelatedProductsCarousel
            title="Similar items"
            subtitle="Items with similar names"
            items={similarCards}
            isLoading={isSimilarLoading}
            isError={similarHasError && similarCards.length === 0}
          />
        ) : null}
      </div>
    </div>
  )
}
