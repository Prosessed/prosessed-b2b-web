"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl } from "@/lib/utils/image-url"

type TransparentLogoProps = {
  src: string
  alt: string
  className?: string
  priority?: boolean
}

const resolveLogoSrc = (src: string) => getDisplayImageUrl(src, getApiBaseUrl()) || src

export const TransparentLogo = ({
  src,
  alt,
  className,
  priority = false,
}: TransparentLogoProps) => {
  const fallbackSrc = resolveLogoSrc(src)
  const processedSrc = `/api/logo?v=6&src=${encodeURIComponent(fallbackSrc)}`
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const displaySrc = failedSrc === src ? fallbackSrc : processedSrc

  const handleError = () => {
    if (failedSrc !== src) setFailedSrc(src)
  }

  return (
    // Processed logos are same-origin PNGs with the baked-in background removed.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={displaySrc}
      alt={alt}
      onError={handleError}
      className={cn("!h-full !w-full !max-h-full !max-w-none object-contain bg-transparent", className)}
      decoding={priority ? "sync" : "async"}
    />
  )
}
