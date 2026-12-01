"use client"

import { useState } from "react"
import { getCountryFlagPngUrl, getCountryFlagUrl } from "@/lib/constants/countries"
import { cn } from "@/lib/utils"

type CountryFlagProps = {
  iso2: string
  name: string
  fallbackColor?: string
  className?: string
}

export const CountryFlag = ({
  iso2,
  name,
  fallbackColor = "#5B6675",
  className,
}: CountryFlagProps) => {
  const [usePng, setUsePng] = useState(false)
  const [failed, setFailed] = useState(false)

  if (failed) {
    return (
      <span
        className={cn(
          "inline-grid h-6 min-w-[32px] place-items-center rounded-[4px] px-1 text-[10px] font-bold tracking-wide text-white",
          className
        )}
        style={{ background: fallbackColor }}
        aria-hidden
      >
        {iso2}
      </span>
    )
  }

  const src = usePng ? getCountryFlagPngUrl(iso2, 160) : getCountryFlagUrl(iso2)

  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote SVG/PNG flag asset
    <img
      src={src}
      alt=""
      width={32}
      height={24}
      loading="lazy"
      decoding="async"
      className={cn(
        "h-6 w-8 shrink-0 rounded-[4px] object-cover",
        "shadow-[0_0_0_1px_rgba(0,0,0,0.10)]",
        "[image-rendering:auto]",
        className
      )}
      aria-hidden
      onError={() => {
        if (!usePng) {
          setUsePng(true)
          return
        }
        setFailed(true)
      }}
      title={name}
    />
  )
}
