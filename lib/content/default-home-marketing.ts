/**
 * Fallback hero when a company has no banners in B2B portal settings.
 * It must not make claims about the company or its products.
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

export const defaultHeroBanners: DefaultHeroBanner[] = [
  {
    id: "default-banner-1",
    image: "/defaults/banner-1.jpg",
    title: "Order online",
    subtitle: "Browse the catalogue and place your orders.",
    ctaText: "Shop Now",
    ctaLink: "/products",
    theme: "light",
    accentCta: true,
  },
]
