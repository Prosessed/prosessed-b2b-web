"use client"

import { ContactPageView } from "@/components/contact/contact-page-view"
import { useBrandOptional } from "@/components/brand-provider"

export default function ContactPage() {
  const brand = useBrandOptional()
  const storeChrome = Boolean(brand?.features.loginHighlights)

  return <ContactPageView storeChrome={storeChrome} />
}
