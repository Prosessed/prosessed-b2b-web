"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl, getThumbnailImageUrl, NO_IMAGE_SRC } from "@/lib/utils/image-url"

export type HomeCategory = {
  value: string
  label: string
  image?: string
  count: number | null
  tint: string
}

type HomeCategoryRailProps = {
  categories: HomeCategory[]
}

const CategoryThumb = ({ category }: { category: HomeCategory }) => {
  const listSrc = getThumbnailImageUrl(category.image, getApiBaseUrl(), 240) || NO_IMAGE_SRC
  const [src, setSrc] = useState(listSrc)

  useEffect(() => {
    setSrc(listSrc)
  }, [listSrc])

  const handleError = () => {
    const original = getDisplayImageUrl(category.image, getApiBaseUrl())
    if (original && src !== original) {
      setSrc(original)
      return
    }
    setSrc(NO_IMAGE_SRC)
  }

  return (
    <span style={{ background: category.tint }}>
      <img src={src} alt="" loading="lazy" decoding="async" onError={handleError} />
    </span>
  )
}

export const HomeCategoryRail = ({ categories }: HomeCategoryRailProps) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(false)
  const [loop, setLoop] = useState(false)
  const items = loop ? [...categories, ...categories] : categories

  // Repeat the list only when one copy overflows; otherwise the duplicates just show.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const measure = () => {
      setLoop((looping) => {
        const oneCopy = looping ? track.scrollWidth / 2 : track.scrollWidth
        return oneCopy > track.clientWidth + 16
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
  }, [categories.length])

  useEffect(() => {
    const track = trackRef.current
    if (!track || !loop) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let frame = 0
    let last = performance.now()
    const step = (now: number) => {
      const elapsed = now - last
      last = now
      if (!pausedRef.current) {
        track.scrollLeft += elapsed * 0.028
        const half = track.scrollWidth / 2
        if (half > 0 && track.scrollLeft >= half) track.scrollLeft -= half
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [loop, categories.length])

  const handlePause = () => {
    pausedRef.current = true
  }

  const handleResume = () => {
    pausedRef.current = false
  }

  if (categories.length === 0) return null

  return (
    <div
      ref={trackRef}
      className="hm-scroll hm-cats"
      onMouseEnter={handlePause}
      onMouseLeave={handleResume}
      onFocus={handlePause}
      onBlur={handleResume}
      onPointerDown={handlePause}
      onPointerUp={handleResume}
    >
      {items.map((category, index) => (
        <Link
          key={`${category.value}-${index}`}
          href={`/products?category=${encodeURIComponent(category.value)}`}
          className="hm-cat"
          aria-hidden={index >= categories.length ? true : undefined}
          tabIndex={index >= categories.length ? -1 : undefined}
        >
          <CategoryThumb category={category} />
          {category.label}
          {category.count != null ? (
            <small>
              {category.count} {category.count === 1 ? "product" : "products"}
            </small>
          ) : null}
        </Link>
      ))}
    </div>
  )
}
