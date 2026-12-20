"use client"

import { useCallback, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { X, ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

type ImageLightboxProps = {
  images: string[]
  index: number
  open: boolean
  onClose: () => void
  onIndexChange: (index: number) => void
  alt: string
}

export const ImageLightbox = ({
  images,
  index,
  open,
  onClose,
  onIndexChange,
  alt,
}: ImageLightboxProps) => {
  const [mounted, setMounted] = useState(false)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) {
      setScale(1)
      return
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      if (e.key === "ArrowLeft") onIndexChange((index - 1 + images.length) % images.length)
      if (e.key === "ArrowRight") onIndexChange((index + 1) % images.length)
    }
    document.addEventListener("keydown", handleKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", handleKey)
      document.body.style.overflow = prev
    }
  }, [open, index, images.length, onClose, onIndexChange])

  const handleWheel = useCallback((e: React.WheelEvent) => {
    // Touch / trackpad pinch-zoom approximation
    e.preventDefault()
    setScale((s) => Math.min(4, Math.max(1, s + (e.deltaY < 0 ? 0.15 : -0.15))))
  }, [])

  if (!mounted || !open || images.length === 0) return null

  const src = images[index] || images[0]

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Product image lightbox"
      onClick={onClose}
    >
      <button
        type="button"
        className="absolute top-4 right-4 min-h-11 min-w-11 rounded-full bg-white/10 text-white focus-brand"
        aria-label="Close lightbox"
        onClick={onClose}
      >
        <X className="mx-auto h-5 w-5" />
      </button>

      {images.length > 1 ? (
        <>
          <button
            type="button"
            className="absolute left-3 top-1/2 -translate-y-1/2 min-h-11 min-w-11 rounded-full bg-white/10 text-white focus-brand"
            aria-label="Previous image"
            onClick={(e) => {
              e.stopPropagation()
              onIndexChange((index - 1 + images.length) % images.length)
            }}
          >
            <ChevronLeft className="mx-auto h-6 w-6" />
          </button>
          <button
            type="button"
            className="absolute right-3 top-1/2 -translate-y-1/2 min-h-11 min-w-11 rounded-full bg-white/10 text-white focus-brand"
            aria-label="Next image"
            onClick={(e) => {
              e.stopPropagation()
              onIndexChange((index + 1) % images.length)
            }}
          >
            <ChevronRight className="mx-auto h-6 w-6" />
          </button>
          <p className="absolute bottom-4 left-1/2 -translate-x-1/2 text-sm text-white/80">
            {index + 1} / {images.length}
          </p>
        </>
      ) : null}

      {/* eslint-disable-next-line @next/next/no-img-element -- lightbox needs dynamic transform scale */}
      <img
        src={src}
        alt={alt}
        className={cn(
          "max-h-[90vh] max-w-[90vw] object-contain select-none",
          scale > 1 && "cursor-grab"
        )}
        style={{ transform: `scale(${scale})`, transition: "transform .12s ease-out" }}
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onWheel={handleWheel}
        onError={(e) => {
          ;(e.target as HTMLImageElement).src = "/placeholder.svg"
        }}
      />
    </div>,
    document.body
  )
}
