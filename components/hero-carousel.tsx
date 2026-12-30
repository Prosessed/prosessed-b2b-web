"use client"
import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ChevronLeft, ChevronRight, Handshake, Leaf, Truck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl } from "@/lib/utils/image-url"

interface HeroHighlight {
  label: string
}

interface HeroBanner {
  id?: string
  image?: string
  image_url?: string
  title?: string
  subtitle?: string
  ctaText?: string
  ctaLink?: string
  redirect_url?: string | null
  theme?: "light" | "dark"
  highlights?: HeroHighlight[]
  accentCta?: boolean
}

interface HeroCarouselProps {
  banners: HeroBanner[]
}

const highlightIcons = [Leaf, Truck, Handshake] as const

export function HeroCarousel({ banners }: HeroCarouselProps) {
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    if (banners.length <= 1) return

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % banners.length)
    }, 5000)

    return () => clearInterval(interval)
  }, [banners.length])

  if (banners.length === 0) return null

  const handleGoToPrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + banners.length) % banners.length)
  }

  const handleGoToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % banners.length)
  }

  const handleGoToSlide = (index: number) => {
    setCurrentIndex(index)
  }

  return (
    <div
      className="relative w-full min-h-[210px] sm:min-h-0 aspect-video sm:aspect-21/9 md:aspect-21/7 overflow-hidden rounded-2xl bg-muted shadow-sm ring-1 ring-border/60"
      role="region"
      aria-roledescription="carousel"
      aria-label="Promotional banners"
    >
      <div
        className="flex transition-transform duration-700 ease-out h-full"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {banners.map((banner, index) => {
          const imageSrc =
            getDisplayImageUrl(banner.image_url || banner.image, getApiBaseUrl()) || "/placeholder.svg"
          const linkHref = banner.redirect_url || banner.ctaLink || "/products"
          const hasCopy = Boolean(banner.title || banner.subtitle || banner.ctaText)
          const isLight = banner.theme === "light"
          const highlights = banner.highlights?.slice(0, 3) ?? []

          return (
            <div key={banner.id || index} className="min-w-full relative h-full">
              <Image
                src={imageSrc || "/placeholder.svg"}
                alt={banner.title || `Banner ${index + 1}`}
                fill
                className="object-cover object-center"
                sizes="(max-width: 768px) 100vw, 1200px"
                priority={index === 0}
              />
              {hasCopy ? (
                <div
                  className={`absolute inset-0 flex items-center ${
                    isLight
                      ? "bg-linear-to-r from-white/92 via-white/75 to-transparent"
                      : "bg-linear-to-r from-black/80 via-black/50 to-black/10"
                  }`}
                >
                  <div className="w-full px-5 sm:px-12 md:px-16 lg:px-20">
                    <div className="max-w-xl">
                      {banner.title ? (
                        <h2
                          className={`hm-hero-title text-xl sm:text-3xl md:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-balance leading-tight mb-2 sm:mb-3 ${
                            isLight ? "text-stone-900" : "text-white drop-shadow-sm"
                          }`}
                        >
                          {banner.title}
                        </h2>
                      ) : null}
                      {banner.subtitle ? (
                        <p
                          className={`hidden sm:block text-sm sm:text-base md:text-lg mb-4 sm:mb-5 max-w-md leading-relaxed ${
                            isLight ? "text-stone-700" : "text-white/90"
                          }`}
                        >
                          {banner.subtitle}
                        </p>
                      ) : null}

                      {highlights.length > 0 ? (
                        <ul className="hidden sm:flex mb-5 sm:mb-6 flex-wrap gap-3 sm:gap-5" aria-label="Key benefits">
                          {highlights.map((item, highlightIndex) => {
                            const Icon = highlightIcons[highlightIndex] ?? Leaf
                            return (
                              <li key={item.label} className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                                    isLight
                                      ? "bg-primary/12 text-primary"
                                      : "bg-white/20 text-white"
                                  }`}
                                >
                                  <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <span
                                  className={`text-xs sm:text-sm font-semibold ${
                                    isLight ? "text-stone-900" : "text-white"
                                  }`}
                                >
                                  {item.label}
                                </span>
                              </li>
                            )
                          })}
                        </ul>
                      ) : null}

                      {banner.ctaText ? (
                        <Link href={linkHref} tabIndex={0} aria-label={banner.ctaText}>
                          <Button
                            size="lg"
                            className={
                              banner.accentCta
                                ? "bg-amber-400 hover:bg-amber-500 text-stone-900 font-bold shadow-lg px-6"
                                : "bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg px-6"
                            }
                          >
                            {banner.ctaText}
                            <ChevronRight className="h-4 w-4 ml-1" aria-hidden="true" />
                          </Button>
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {banners.length > 1 ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleGoToPrevious}
            aria-label="Previous banner"
            className="hidden sm:inline-flex absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 hover:bg-white shadow-lg z-10"
          >
            <ChevronLeft className="h-6 w-6 text-neutral-900" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleGoToNext}
            aria-label="Next banner"
            className="hidden sm:inline-flex absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-white/90 hover:bg-white shadow-lg z-10"
          >
            <ChevronRight className="h-6 w-6 text-neutral-900" aria-hidden="true" />
          </Button>

          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-10"
            role="tablist"
            aria-label="Banner slides"
          >
            {banners.map((_, index) => (
              <button
                key={index}
                type="button"
                role="tab"
                aria-selected={index === currentIndex}
                onClick={() => handleGoToSlide(index)}
                className={`h-2 rounded-full transition-all ${
                  index === currentIndex ? "w-8 bg-white shadow" : "w-2 bg-white/50 hover:bg-white/70"
                }`}
                aria-label={`Go to slide ${index + 1}`}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
