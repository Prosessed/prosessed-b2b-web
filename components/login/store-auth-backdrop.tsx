"use client"

import type { ReactNode } from "react"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { cn } from "@/lib/utils"

type StoreAuthBackdropProps = {
  children: ReactNode
  className?: string
}

/** Shared store auth page chrome: IBM Plex + soft green glow/grid (light & dark). */
export const StoreAuthBackdrop = ({ children, className }: StoreAuthBackdropProps) => (
  <div
    className={cn(
      ibmPlexSans.variable,
      ibmPlexSans.className,
      "relative min-h-[calc(100dvh-4rem)] overflow-x-clip bg-[#F6F8F6] text-[#1A2330]",
      "dark:bg-[#0E1310] dark:text-[#F2F5F2]",
      "font-[family-name:var(--font-ibm-plex-sans),ui-sans-serif,system-ui,sans-serif]",
      className
    )}
  >
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "radial-gradient(900px 520px at 8% 10%, rgba(46,139,58,.10), transparent 60%), radial-gradient(700px 480px at 95% 90%, rgba(46,139,58,.08), transparent 60%), #F6F8F6",
        }}
      />
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "radial-gradient(900px 520px at 8% 10%, rgba(46,139,58,.16), transparent 60%), radial-gradient(700px 480px at 95% 90%, rgba(46,139,58,.12), transparent 60%), #0E1310",
        }}
      />
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          backgroundImage:
            "linear-gradient(rgba(7,90,14,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(7,90,14,.045) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at 30% 30%, #000 0%, transparent 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at 30% 30%, #000 0%, transparent 70%)",
        }}
      />
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          backgroundImage:
            "linear-gradient(rgba(168,240,180,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(168,240,180,.06) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at 30% 30%, #000 0%, transparent 70%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at 30% 30%, #000 0%, transparent 70%)",
        }}
      />
    </div>
    <div className="relative z-10 w-full">{children}</div>
  </div>
)
