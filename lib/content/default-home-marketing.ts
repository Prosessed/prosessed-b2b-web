/**
 * Fallback home marketing when a company has no banners/deals
 * configured in B2B portal settings.
 *
 * Styled after typical ProSessed client portals (dry goods wholesale:
 * legumes, pulses, grains, spices, nuts & dried fruits).
 */

export type DefaultHeroHighlight = {
  label: string
}

export type DefaultHeroBanner = {
  id: string
  image: string
  title: string
  subtitle: string
  ctaText: string
  ctaLink: string
  /** Light panel + dark text (client Agro Foods style). */
  theme?: "light" | "dark"
  highlights?: DefaultHeroHighlight[]
  /** Warm yellow CTA like client “Shop Now” buttons. */
  accentCta?: boolean
}

export type DefaultDeal = {
  id: string
  title: string
  subtitle: string
  description: string
  image: string
  ctaText: string
  ctaLink: string
  badge: string
  gradient: string
}

export const defaultHeroBanners: DefaultHeroBanner[] = [
  {
    id: "default-banner-1",
    image: "/defaults/banner-1.jpg",
    title: "Your Trusted B2B Partner",
    subtitle: "High-quality legumes, pulses, grains and spices for your business.",
    ctaText: "Shop Now",
    ctaLink: "/products",
    theme: "light",
    accentCta: true,
    highlights: [
      { label: "Premium Quality" },
      { label: "Reliable Supply" },
      { label: "Trusted Partner" },
    ],
  },
  {
    id: "default-banner-2",
    image: "/defaults/banner-2.jpg",
    title: "Premium Spices for Your Business",
    subtitle: "Wide range of whole and ground spices, sourced for trade buyers.",
    ctaText: "Shop Spices",
    ctaLink: "/products",
    theme: "dark",
    accentCta: true,
    highlights: [
      { label: "Whole & Ground" },
      { label: "Export Grade" },
      { label: "Consistent Supply" },
    ],
  },
  {
    id: "default-banner-3",
    image: "/defaults/banner-3.jpg",
    title: "Nuts, Dry Fruits & More",
    subtitle: "Bulk-ready packs for wholesalers, retailers and food service.",
    ctaText: "Shop Now",
    ctaLink: "/products",
    theme: "light",
    accentCta: true,
    highlights: [
      { label: "100% Natural" },
      { label: "Trade Packs" },
      { label: "Quality Assured" },
    ],
  },
]

export const defaultDeals: DefaultDeal[] = [
  {
    id: "default-deal-1",
    title: "Special Price",
    subtitle: "On selected pulses & grains",
    description: "Trade pricing on everyday dry goods",
    image: "/defaults/deal-1.jpg",
    ctaText: "View Deal",
    ctaLink: "/products",
    badge: "Hot Deal",
    gradient: "from-orange-500 to-red-500",
  },
  {
    id: "default-deal-2",
    title: "Buy 10 + 1 Free",
    subtitle: "On selected nuts & dry fruits",
    description: "Wholesale case scheme for trade buyers",
    image: "/defaults/deal-2.jpg",
    ctaText: "View Deal",
    ctaLink: "/products",
    badge: "Hot Deal",
    gradient: "from-violet-500 to-indigo-600",
  },
  {
    id: "default-deal-3",
    title: "Buy 1 Get 1 Free",
    subtitle: "On selected spices & more",
    description: "Limited scheme — while stocks last",
    image: "/defaults/deal-3.jpg",
    ctaText: "View Deal",
    ctaLink: "/products",
    badge: "Hot Deal",
    gradient: "from-emerald-500 to-green-700",
  },
]
