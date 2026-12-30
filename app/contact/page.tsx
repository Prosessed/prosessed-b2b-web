"use client"

import { ContactPageView } from "@/components/contact/contact-page-view"
import { useBrandOptional } from "@/components/brand-provider"

export default function ContactPage() {
  const brand = useBrandOptional()
  const storeChrome = Boolean(brand?.features.loginHighlights)

  const companyName = brand?.branding.logoUrl ? brand.branding.productName : undefined

  return <ContactPageView storeChrome={storeChrome} companyName={companyName} />
}
