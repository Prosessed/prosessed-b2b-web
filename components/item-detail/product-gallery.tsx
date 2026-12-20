"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { ImageLightbox } from "@/components/item-detail/image-lightbox"

type ProductGalleryProps = {
  images: string[]
  alt: string
  className?: string
}

export const ProductGallery = ({ images, alt, className }: ProductGalleryProps) => {
  const list = images.length > 0 ? images : ["/placeholder.svg"]
  const multi = list.length > 1
  const [index, setIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [zooming, setZooming] = useState(false)
  const [canHover, setCanHover] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const viewerRef = useRef<HTMLDivElement>(null)
  const pointerStartX = useRef(0)
  const moved = useRef(false)
  const swipeStartX = useRef<number | null>(null)

  const imageListKey = list.join("|")

  useEffect(() => {
    setIndex(0)
  }, [imageListKey])

  useEffect(() => {
    const hoverMq = window.matchMedia("(hover: hover)")
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const sync = () => {
      setCanHover(hoverMq.matches)
      setReducedMotion(motionMq.matches)
    }
    sync()
    hoverMq.addEventListener("change", sync)
    motionMq.addEventListener("change", sync)
    return () => {
      hoverMq.removeEventListener("change", sync)
      motionMq.removeEventListener("change", sync)
    }
  }, [])

  const go = useCallback(
    (n: number) => {
      if (!multi) return
      setIndex((n + list.length) % list.length)
      setZooming(false)
    },
    [list.length, multi]
  )

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canHover || reducedMotion) return
    const el = viewerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const zx = ((e.clientX - r.left) / r.width) * 100
    const zy = ((e.clientY - r.top) / r.height) * 100
    el.style.setProperty("--zx", `${zx}%`)
    el.style.setProperty("--zy", `${zy}%`)
    setZooming(true)
  }

  const handleMouseLeave = () => setZooming(false)

  const handlePointerDown = (e: React.PointerEvent) => {
    pointerStartX.current = e.clientX
    moved.current = false
    swipeStartX.current = e.clientX
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (Math.abs(e.clientX - pointerStartX.current) > 8) moved.current = true
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (swipeStartX.current != null && multi) {
      const d = e.clientX - swipeStartX.current
      if (Math.abs(d) > 40) go(index + (d < 0 ? 1 : -1))
    }
    swipeStartX.current = null
  }

  const handleClick = (e: React.MouseEvent) => {
    if (moved.current) return
    if ((e.target as HTMLElement).closest("[data-gallery-arrow],[data-gallery-thumb]")) return
    setLightboxOpen(true)
  }

  return (
    <div className={cn("gal zoomable min-w-0", multi && "multi", className)}>
      <div className="main min-w-0">
        <div
          ref={viewerRef}
          tabIndex={0}
          role="group"
          aria-label="Product images"
          className={cn(
            "group/viewer relative aspect-square overflow-hidden rounded-[10px] border border-[color:var(--marketplace-line)] bg-[color:var(--marketplace-panel)] select-none touch-pan-y outline-none focus-brand",
            canHover && "cursor-zoom-in",
            zooming && canHover && !reducedMotion && "zooming"
          )}
          style={
            {
              ["--zx" as string]: "50%",
              ["--zy" as string]: "50%",
            } as React.CSSProperties
          }
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClick={handleClick}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") go(index - 1)
            if (e.key === "ArrowRight") go(index + 1)
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              setLightboxOpen(true)
            }
          }}
        >
          <div
            className="track flex h-full transition-transform duration-300 ease-out"
            style={{ transform: `translateX(-${index * 100}%)` }}
          >
            {list.map((src, i) => (
              <div
                key={`${src}-${i}`}
                className={cn("slide relative h-full w-full shrink-0 grow-0 basis-full", i === index && "act z-[2]")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- zoom transform-origin needs native img */}
                <img
                  src={src}
                  alt={`${alt} ${i + 1}`}
                  loading={i === 0 ? "eager" : "lazy"}
                  draggable={false}
                  className={cn(
                    "h-full w-full object-contain p-3 sm:p-5",
                    multi && "pb-[78px]",
                    !reducedMotion && "transition-transform duration-[120ms] ease-out",
                    zooming && canHover && !reducedMotion && i === index && "will-change-transform"
                  )}
                  style={
                    zooming && canHover && !reducedMotion && i === index
                      ? {
                          transform: "scale(2.3)",
                          transformOrigin: "var(--zx) var(--zy)",
                        }
                      : undefined
                  }
                  onError={(e) => {
                    ;(e.target as HTMLImageElement).src = "/placeholder.svg"
                  }}
                />
              </div>
            ))}
          </div>

          {multi ? (
            <>
              <button
                type="button"
                data-gallery-arrow
                aria-label="Previous image"
                className="arrow prev absolute left-2.5 top-1/2 z-[5] grid size-[34px] -translate-y-1/2 place-items-center rounded-full border border-[color:var(--marketplace-line)] bg-white/94 text-[color:var(--marketplace-text)] opacity-0 transition-opacity group-hover/viewer:opacity-100 focus-visible:opacity-100 focus-brand"
                onClick={(e) => {
                  e.stopPropagation()
                  go(index - 1)
                }}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                data-gallery-arrow
                aria-label="Next image"
                className="arrow next absolute right-2.5 top-1/2 z-[5] grid size-[34px] -translate-y-1/2 place-items-center rounded-full border border-[color:var(--marketplace-line)] bg-white/94 text-[color:var(--marketplace-text)] opacity-0 transition-opacity group-hover/viewer:opacity-100 focus-visible:opacity-100 focus-brand"
                onClick={(e) => {
                  e.stopPropagation()
                  go(index + 1)
                }}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <span className="count absolute left-2.5 top-2.5 z-[5] rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-medium text-white">
                {index + 1} / {list.length}
              </span>
            </>
          ) : null}

          {multi ? (
            <div
              data-gallery-thumb
              className="thumbs absolute bottom-2.5 left-1/2 z-[6] flex max-w-[calc(100%-20px)] -translate-x-1/2 gap-2 overflow-auto p-1"
              onMouseEnter={() => setZooming(false)}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {list.map((src, i) => (
                <button
                  key={`thumb-${src}-${i}`}
                  type="button"
                  data-gallery-thumb
                  aria-label={`Show image ${i + 1}`}
                  aria-current={i === index}
                  className={cn(
                    "thumb h-[58px] w-[58px] shrink-0 overflow-hidden rounded-lg border bg-white p-1 focus-brand max-[600px]:h-12 max-[600px]:w-12",
                    i === index
                      ? "border-2 border-[color:var(--brand)] shadow-[0_0_0_3px_var(--brand-soft)] opacity-100"
                      : "border-[color:var(--marketplace-line)] opacity-70 hover:opacity-100"
                  )}
                  onClick={() => go(i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt=""
                    className="h-full w-full object-contain"
                    loading="lazy"
                    onError={(e) => {
                      ;(e.target as HTMLImageElement).src = "/placeholder.svg"
                    }}
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <ImageLightbox
        images={list}
        index={index}
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        onIndexChange={setIndex}
        alt={alt}
      />
    </div>
  )
}
