"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl, getThumbnailImageUrl } from "@/lib/utils/image-url"

export type HomeBanner = {
  id: string
  image: string
  title?: string
  redirect?: string | null
}

type HomeHeroProps = {
  banners: HomeBanner[]
}

export const HomeHero = ({ banners }: HomeHeroProps) => {
  const [index, setIndex] = useState(0)
  const current = banners[index] ?? banners[0]
  const thumbnailSrc = current
    ? getThumbnailImageUrl(current.image, getApiBaseUrl(), 640) || current.image
    : ""
  const originalSrc = current ? getDisplayImageUrl(current.image, getApiBaseUrl()) || current.image : ""
  const [imageSrc, setImageSrc] = useState(thumbnailSrc)

  useEffect(() => {
    setIndex(0)
  }, [banners.length])

  useEffect(() => {
    if (banners.length <= 1) return
    const timer = window.setInterval(() => {
      setIndex((currentIndex) => (currentIndex + 1) % banners.length)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [banners.length])

  useEffect(() => {
    setImageSrc(thumbnailSrc)
  }, [thumbnailSrc])

  if (!current) return null

  const href = current.redirect || "/products"

  const handleImageError = () => {
    if (originalSrc && imageSrc !== originalSrc) setImageSrc(originalSrc)
  }

  const handlePrev = () => {
    setIndex((currentIndex) => (currentIndex - 1 + banners.length) % banners.length)
  }

  const handleNext = () => {
    setIndex((currentIndex) => (currentIndex + 1) % banners.length)
  }

  const handleDot = (nextIndex: number) => {
    setIndex(nextIndex)
  }

  return (
    <div>
      <div className="hm-hero" role="region" aria-roledescription="carousel" aria-label="Promotional banners">
        <Link href={href} aria-label={current.title || "Open banner"}>
          <img src={imageSrc} alt={current.title || ""} onError={handleImageError} />
        </Link>
        {banners.length > 1 ? (
          <>
            <button type="button" className="hm-arrow hm-arrow-prev" onClick={handlePrev} aria-label="Previous banner">
              ‹
            </button>
            <button type="button" className="hm-arrow hm-arrow-next" onClick={handleNext} aria-label="Next banner">
              ›
            </button>
          </>
        ) : null}
      </div>
      {banners.length > 1 ? (
        <div className="hm-dots" role="tablist" aria-label="Banner slides">
          {banners.map((banner, bannerIndex) => (
            <button
              key={banner.id}
              type="button"
              role="tab"
              aria-selected={bannerIndex === index}
              aria-label={`Show banner ${bannerIndex + 1}`}
              onClick={() => handleDot(bannerIndex)}
              style={{
                width: bannerIndex === index ? 26 : 8,
                background: bannerIndex === index ? "#0b6b1d" : "#cbd3cd",
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
