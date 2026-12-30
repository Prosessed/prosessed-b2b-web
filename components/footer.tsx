"use client"

import { useEffect, useState } from "react"
import type { ComponentType } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Mail, Phone, Globe, MapPin, Instagram, Facebook, Twitter, Linkedin, Youtube, ArrowRight } from "lucide-react"
import { apiClient } from "@/lib/api/client"
import { useAuth } from "@/lib/auth/context"
import { useBannersAndDeals, useCompanyPages } from "@/lib/api/hooks"
import { useBrandOptional } from "@/components/brand-provider"
import { PortalWordmark } from "@/components/portal-wordmark"
import { TenantLogo } from "@/components/tenant-logo"
import { TransparentLogo } from "@/components/transparent-logo"
import { useItemGroupTree, type ItemGroupNode } from "@/hooks/useItemGroupTree"
import { filledCompanyField } from "@/lib/company-pages"

interface CompanyDetails {
  company_name: string
  company_currency: string
  abn: string
  mobile: string
  email: string
  website: string
  address: string
}

const FooterColumn = ({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) => (
  <div>
    <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
      {title}
    </h3>
    <div className="space-y-2 text-sm text-muted-foreground">{children}</div>
  </div>
)

const FooterLink = ({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) => (
  <Link href={href} className="block hover:text-primary transition-colors">
    {children}
  </Link>
)

const toHref = (value: string): string => {
  if (
    value.startsWith("/") ||
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("mailto:") ||
    value.startsWith("tel:")
  ) {
    return value
  }
  return `https://${value}`
}

const FooterHref = ({
  href,
  children,
}: {
  href: string
  children: React.ReactNode
}) => {
  const external = /^https?:\/\//i.test(href)
  if (!external) {
    return <FooterLink href={href}>{children}</FooterLink>
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="block hover:text-primary transition-colors"
    >
      {children}
    </a>
  )
}

const filledField = filledCompanyField

const parentCategoriesFromTree = (data: ItemGroupNode[] | undefined): ItemGroupNode[] => {
  if (!data?.length) return []
  const rootItem = data[0]
  if (rootItem?.children && Array.isArray(rootItem.children) && rootItem.children.length > 0) {
    return rootItem.children
  }
  return data.filter((item) => item.value !== "All Item Groups")
}

export function Footer() {
  const [branding, setBranding] = useState<CompanyDetails | null>(null)
  const { isAuthenticated } = useAuth()
  const pathname = usePathname()
  const { data: bannersData } = useBannersAndDeals()
  const { companyPages } = useCompanyPages()
  const { data: categoryTree } = useItemGroupTree(false)
  const brand = useBrandOptional()
  const isBrandedTenant =
    Boolean(brand) &&
    !brand?.isDefault &&
    (Boolean(brand?.branding.logoUrl) || Boolean(brand?.features.distinctShell))
  const productName = isBrandedTenant ? brand!.branding.productName : "B2B Ordering Portal"
  const brandDescription = brand?.branding.description?.trim() || ""
  const tagline =
    (isBrandedTenant && brand?.branding.tagline) ||
    (brandDescription && brandDescription !== "B2B commerce platform for quick ordering"
      ? brandDescription
      : "Wholesale ordering for trade customers")
  const isDistinctShell = Boolean(brand?.features.distinctShell)
  const hasTenantLogo = isBrandedTenant && Boolean(brand?.branding.logoUrl)

  const isAuthRoute =
    pathname.startsWith("/login") || pathname.startsWith("/signup")
  const isContactPage = pathname.startsWith("/contact")
  const hideSiteFooter = isAuthRoute || isContactPage

  useEffect(() => {
    if (hideSiteFooter || branding) return

    const loadBranding = async () => {
      try {
        const details = await apiClient.getCompanyDetails()
        if (details?.company_name || details?.email || details?.address) {
          setBranding(details)
        }
      } catch {
        // Fallback to static content
      }
    }
    loadBranding()
  }, [hideSiteFooter, branding])

  if (hideSiteFooter) {
    return null
  }

  const companyAddress = filledField(branding?.address)
  const companyEmail = filledField(branding?.email)
  const companyMobile = filledField(branding?.mobile)
  const signedInPages = isAuthenticated ? companyPages : null
  const settingsEmail = filledField(signedInPages?.contact_us_email)
  const settingsPhone = filledField(signedInPages?.contact_us_phone)
  const displayEmail = settingsEmail || companyEmail
  const displayMobile = settingsPhone || companyMobile
  const companyWebsite = filledField(branding?.website)
  const companyAbn = filledField(branding?.abn)
  const hasContactDetails = Boolean(companyAddress || displayEmail || displayMobile || companyWebsite)
  const websiteUrl = companyWebsite.startsWith("http") ? companyWebsite : `https://${companyWebsite}`

  const social = bannersData?.social_handles
  const socialLinks: Array<{
    key: string
    label: string
    url: string
    icon: ComponentType<{ className?: string }>
  }> = [
    social?.linkedin_url ? { key: "linkedin", label: "LinkedIn", url: social.linkedin_url, icon: Linkedin } : null,
    social?.youtube_url ? { key: "youtube", label: "YouTube", url: social.youtube_url, icon: Youtube } : null,
    social?.facebook_url ? { key: "facebook", label: "Facebook", url: social.facebook_url, icon: Facebook } : null,
    social?.instagram_url ? { key: "instagram", label: "Instagram", url: social.instagram_url, icon: Instagram } : null,
    social?.twitter_url ? { key: "twitter", label: "Twitter", url: social.twitter_url, icon: Twitter } : null,
  ].filter(Boolean) as Array<{
    key: string
    label: string
    url: string
    icon: ComponentType<{ className?: string }>
  }>

  const categories = parentCategoriesFromTree(categoryTree).slice(0, 6)
  const aboutUsUrl = filledField(signedInPages?.about_us_url)
  const ourStoryUrl = filledField(signedInPages?.our_story_url)
  const contactUsPhone = settingsPhone
  const contactUsEmail = settingsEmail
  const hasCompanyLinks = Boolean(aboutUsUrl || ourStoryUrl || contactUsPhone || contactUsEmail)
  const footerColumnCount = 3 + (hasCompanyLinks ? 1 : 0) + (hasContactDetails ? 1 : 0)
  const footerGridClass =
    footerColumnCount >= 5
      ? "grid grid-cols-2 gap-8 md:grid-cols-3 lg:grid-cols-5"
      : footerColumnCount === 4
        ? "grid grid-cols-2 gap-8 lg:grid-cols-4"
        : "grid grid-cols-1 gap-8 sm:grid-cols-3"
  const companyLogo = bannersData?.company_logo
  const year = new Date().getFullYear()
  const legalName = branding?.company_name || productName

  return (
    <footer
      className={
        isDistinctShell
          ? "site-chrome mt-16 border-t border-primary/15"
          : "site-chrome mt-16 border-t border-black/5 dark:border-white/10"
      }
    >
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="flex flex-col items-center text-center">
          <Link href="/" aria-label={productName} className="mb-3">
            {hasTenantLogo ? (
              <TenantLogo className="h-10 w-auto" size={40} />
            ) : companyLogo ? (
              <span className="relative inline-block h-12 w-40 overflow-hidden bg-transparent">
                <TransparentLogo
                  src={companyLogo}
                  alt={productName}
                  className="absolute inset-0"
                />
              </span>
            ) : (
              <PortalWordmark name={productName} size="footer" />
            )}
          </Link>
          <p className="max-w-xl text-sm text-muted-foreground">{tagline}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {legalName}
            {companyAbn ? ` · ABN ${companyAbn}` : ""}
          </p>
          {socialLinks.length > 0 && (
            <div className="mt-4 flex items-center justify-center gap-3">
              {socialLinks.map((item) => {
                const Icon = item.icon
                return (
                  <a
                    key={item.key}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-primary"
                    aria-label={item.label}
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                )
              })}
            </div>
          )}
        </div>

        <div className="mt-8 border-t border-black/5 pt-8 dark:border-white/10">
          <div className={footerGridClass}>
            {hasCompanyLinks ? (
              <FooterColumn title="Company">
                {aboutUsUrl ? <FooterHref href={toHref(aboutUsUrl)}>About us</FooterHref> : null}
                {ourStoryUrl ? <FooterHref href={toHref(ourStoryUrl)}>Our story</FooterHref> : null}
                {contactUsPhone || contactUsEmail ? (
                  <FooterLink href="/contact">Contact us</FooterLink>
                ) : null}
              </FooterColumn>
            ) : null}

            <FooterColumn title="Categories">
              {categories.length > 0 ? (
                categories.map((category) => (
                  <FooterLink
                    key={category.value}
                    href={`/products?category=${encodeURIComponent(category.value)}`}
                  >
                    {category.label || category.title || category.value}
                  </FooterLink>
                ))
              ) : (
                <FooterLink href="/products">All products</FooterLink>
              )}
            </FooterColumn>

            <FooterColumn title="Help">
              <FooterLink href="/contact">Shipping</FooterLink>
              <FooterLink href="/return-requests">Refunds</FooterLink>
              <FooterLink href="/contact">FAQ</FooterLink>
            </FooterColumn>

            <FooterColumn title="Portal">
              <FooterLink href="/products">Place order</FooterLink>
              <FooterLink href="/orders">View orders</FooterLink>
              <FooterLink href="/orders">Track dispatch</FooterLink>
              <FooterLink href="/statements">Ledger statement</FooterLink>
            </FooterColumn>

            {hasContactDetails ? (
              <FooterColumn title="Contact">
                {companyAddress ? (
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{companyAddress}</span>
                  </div>
                ) : null}
                {displayEmail ? (
                  <a
                    href={`mailto:${displayEmail}`}
                    className="flex items-center gap-2 hover:text-primary"
                  >
                    <Mail className="h-4 w-4 shrink-0 text-primary" />
                    <span className="break-all">{displayEmail}</span>
                  </a>
                ) : null}
                {displayMobile ? (
                  <a
                    href={`tel:${displayMobile.replace(/\s/g, "")}`}
                    className="flex items-center gap-2 hover:text-primary"
                  >
                    <Phone className="h-4 w-4 shrink-0 text-primary" />
                    <span>{displayMobile}</span>
                  </a>
                ) : null}
                {companyWebsite ? (
                  <a
                    href={websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 hover:text-primary"
                  >
                    <Globe className="h-4 w-4 shrink-0 text-primary" />
                    <span className="whitespace-nowrap">{companyWebsite}</span>
                  </a>
                ) : null}
              </FooterColumn>
            ) : null}
          </div>
        </div>

        {!isAuthenticated && (
          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-black/5 bg-white px-5 py-4 dark:border-white/10 dark:bg-[#0a0a0a] sm:flex-row sm:items-center">
            <div>
              <p className="font-semibold text-foreground">Not a customer?</p>
              <p className="text-sm text-muted-foreground">Open a trade account to order online.</p>
            </div>
            <Link
              href="/signup"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Sign up here
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        )}

        <div className="mt-8 flex flex-col gap-3 border-t border-black/5 pt-5 text-xs text-muted-foreground dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {legalName} · Powered by{" "}
            <Link
              href="https://prosessed.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              prosessed.ai
            </Link>
          </p>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-primary">
              Terms of use
            </Link>
            <Link href="/privacy" className="hover:text-primary">
              Privacy policy
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
