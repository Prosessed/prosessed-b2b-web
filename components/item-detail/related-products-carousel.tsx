"use client"

import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { ItemRelCard, type ItemRelCardProps } from "@/components/item-detail/item-rel-card"
import { cn } from "@/lib/utils"

type RelatedProductsCarouselProps = {
  title: string
  subtitle?: string
  /** When set, the title becomes a link with a trailing ›. */
  titleHref?: string
  items: ItemRelCardProps[]
  isLoading?: boolean
  /** Independent failure: the section renders nothing instead of throwing. */
  isError?: boolean
}

const SKELETON_COUNT = 5
const SCROLL_EDGE_TOLERANCE_PX = 2

export const RelatedProductsCarousel = ({
  title,
  subtitle,
  titleHref,
  items,
  isLoading = false,
  isError = false,
}: RelatedProductsCarouselProps) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(false)

  const updateScrollState = useCallback(() => {
    const track = trackRef.current
    if (!track) return
    setCanScrollPrev(track.scrollLeft > SCROLL_EDGE_TOLERANCE_PX)
    setCanScrollNext(
      track.scrollLeft + track.clientWidth < track.scrollWidth - SCROLL_EDGE_TOLERANCE_PX
    )
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    updateScrollState()
    const resizeObserver = new ResizeObserver(updateScrollState)
    resizeObserver.observe(track)
    return () => resizeObserver.disconnect()
  }, [updateScrollState, items.length, isLoading])

  const handleScrollBy = (direction: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: "smooth" })
  }

  // Keep the section chrome visible — never blank the whole PDP related block
  if (!isLoading && !isError && items.length === 0) return null

  const headingId = `related-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`

  return (
    <section aria-labelledby={headingId} className="rsec">
      <div className="rhead">
        <div className="min-w-0">
          <h2 id={headingId}>
            {titleHref ? (
              <Link
                href={titleHref}
                className="focus-brand rounded"
                aria-label={`${title} — view all`}
              >
                {title} <span aria-hidden="true">›</span>
              </Link>
            ) : (
              title
            )}
          </h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>

        <div className="rnav" aria-hidden={isLoading ? undefined : false}>
          <button
            type="button"
            onClick={() => handleScrollBy(-1)}
            disabled={isLoading || isError || !canScrollPrev}
            aria-label={`Previous ${title}`}
            className="focus-brand"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => handleScrollBy(1)}
            disabled={isLoading || isError || !canScrollNext}
            aria-label={`Next ${title}`}
            className="focus-brand"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {isError && !isLoading && items.length === 0 ? (
        <p className="text-sm text-[color:var(--marketplace-muted)] pb-6 m-0">
          Couldn’t load these items. Try refreshing the page.
        </p>
      ) : null}

      <div
        ref={trackRef}
        onScroll={updateScrollState}
        role="list"
        aria-busy={isLoading}
        className="rtrack"
      >
        {isLoading
          ? Array.from({ length: SKELETON_COUNT }).map((_, index) => (
              <div
                key={index}
                role="listitem"
                aria-hidden="true"
                className={cn("rcard", "pointer-events-none")}
              >
                <div className="rimg animate-pulse bg-[var(--marketplace-field)]" />
                <div className="rbody">
                  <div className="h-3.5 w-full animate-pulse rounded bg-[var(--marketplace-field)] min-h-[2.7em]" />
                  <div className="rprice">
                    <div className="h-5 w-20 animate-pulse rounded bg-[var(--marketplace-field)]" />
                  </div>
                  <div className="radd">
                    <div className="h-[38px] w-full animate-pulse rounded-full bg-[var(--marketplace-field)]" />
                  </div>
                </div>
              </div>
            ))
          : items.map((item) => (
              <div key={item.id} role="listitem" className="h-full min-w-0">
                <ItemRelCard {...item} />
              </div>
            ))}
      </div>
    </section>
  )
}