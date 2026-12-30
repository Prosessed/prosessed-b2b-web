"use client"

import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ArrowRight } from "lucide-react"
import { motion } from "framer-motion"
import Image from "next/image"
import { useBannersAndDeals } from "@/lib/api/hooks"
import { Skeleton } from "@/components/ui/skeleton"
import { getApiBaseUrl } from "@/lib/api/client"
import { getDisplayImageUrl } from "@/lib/utils/image-url"

type StickyDealCardsProps = {
  cardsOnly?: boolean
}

export function StickyDealCards({ cardsOnly = false }: StickyDealCardsProps) {
  const { data, isLoading, isValidating } = useBannersAndDeals()

  const deals = (data?.deals || []).map((deal, index) => ({
    id: String(index),
    title: deal.title,
    subtitle: "",
    description: deal.tag || "Special Deal",
    image: deal.image_url || "/placeholder.svg",
    ctaText: "View Deal",
    ctaLink: deal.redirect_url || "/products",
    badge: deal.tag || "Hot Deal",
    gradient:
      index % 3 === 0
        ? "from-orange-500 to-red-500"
        : index % 3 === 1
          ? "from-violet-500 to-indigo-600"
          : "from-emerald-500 to-green-700",
  }))

  const waitingForDeals = isLoading || isValidating
  if (!waitingForDeals && deals.length === 0) return null

  if (waitingForDeals && deals.length === 0) {
    return (
      <div className={cardsOnly ? undefined : "py-8"} aria-busy="true" aria-label="Loading special deals">
        {cardsOnly ? null : (
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-3xl font-black tracking-tight">Special Deals</h2>
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="aspect-video rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <section className={cardsOnly ? undefined : "py-8"} aria-label="Special deals">
      {cardsOnly ? null : (
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
              Trade schemes
            </p>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">Special Deals</h2>
          </div>
          <Link
            href="/products"
            className="text-sm font-bold text-primary flex items-center gap-1.5 hover:gap-2 transition-all shrink-0"
            aria-label="View all products"
          >
            View all
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
        {deals.map((deal, index) => (
          <motion.div
            key={deal.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: index * 0.08 }}
            whileHover={{ y: -6 }}
          >
            <Link href={deal.ctaLink} aria-label={`${deal.title} — ${deal.ctaText}`}>
              <Card className="overflow-hidden hover:shadow-xl transition-all duration-300 border border-border/40 hover:border-primary/35 group h-full relative rounded-2xl">
                <div className="absolute inset-0">
                  <Image
                    src={getDisplayImageUrl(deal.image, getApiBaseUrl()) || "/placeholder.svg"}
                    alt=""
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    quality={90}
                    className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
                  />
                  <div
                    className={`absolute inset-0 bg-linear-to-br ${deal.gradient} opacity-50 group-hover:opacity-60 transition-opacity`}
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-black/90 via-black/50 to-black/15" />
                </div>

                <div className="relative p-6 flex flex-col h-full min-h-[220px]">
                  <div className="mb-4 text-left">
                    <Badge className="mb-3 bg-white/20 backdrop-blur-sm text-white border-white/30 font-bold">
                      {deal.badge}
                    </Badge>
                    <h3 className="text-2xl font-black mb-1 text-white tracking-tight">{deal.title}</h3>
                    {deal.subtitle ? (
                      <p className="text-base font-semibold text-white/95 mb-2">{deal.subtitle}</p>
                    ) : null}
                    {deal.description && deal.description !== deal.badge ? (
                      <p className="text-sm text-white/85 leading-relaxed">{deal.description}</p>
                    ) : null}
                  </div>
                  <div className="mt-auto">
                    <div className="flex items-center gap-2 text-white font-bold group-hover:gap-3 transition-all bg-white/15 backdrop-blur-sm px-4 py-2.5 rounded-xl w-fit border border-white/25">
                      <span>{deal.ctaText}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </Card>
            </Link>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
