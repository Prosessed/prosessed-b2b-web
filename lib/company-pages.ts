export type CompanyPagesContact = {
  contact_us_email?: string | number | null
  contact_us_phone?: string | number | null
}

export type ContactCard = {
  id: string
  title: string
  value: string
  hint: string
  href: string
  actionLabel: string
  copyValue: string
  icon: "mail" | "phone"
  whatsappHref?: string
}

export const GUEST_CONTACT_CARDS: ContactCard[] = [
  {
    id: "email",
    title: "Email us",
    value: "care@prosessed.com",
    hint: "Include your order or invoice number so we can help faster.",
    href: "mailto:care@prosessed.com",
    actionLabel: "Send email",
    copyValue: "care@prosessed.com",
    icon: "mail",
  },
  {
    id: "au",
    title: "Call Australia",
    value: "+61 473 933 034",
    hint: "For customers in Australia.",
    href: "tel:+61473933034",
    actionLabel: "Call now",
    copyValue: "+61 473 933 034",
    icon: "phone",
  },
  {
    id: "in",
    title: "Call India",
    value: "+91 72761 06858",
    hint: "For customers in India.",
    href: "tel:+917276106858",
    actionLabel: "Call now",
    copyValue: "+91 72761 06858",
    icon: "phone",
  },
]

const EMPTY_MARKERS = new Set(["null", "none", "n/a", "-", "undefined"])

export const filledCompanyField = (value: unknown): string => {
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  if (typeof value !== "string") return ""
  const text = value.trim()
  if (!text) return ""
  if (EMPTY_MARKERS.has(text.toLowerCase())) return ""
  return text
}

export const toTelHref = (phone: string): string => {
  const dial = phone.replace(/[^\d+]/g, "")
  return dial ? `tel:${dial}` : ""
}

export const toWhatsAppHref = (phone: string): string => {
  const digits = phone.replace(/\D/g, "")
  return digits ? `https://wa.me/${digits}` : ""
}

export const contactCardsFromCompanyPages = (
  pages: CompanyPagesContact | null | undefined,
): ContactCard[] => {
  const email = filledCompanyField(pages?.contact_us_email)
  const phone = filledCompanyField(pages?.contact_us_phone)
  const cards: ContactCard[] = []

  if (email) {
    cards.push({
      id: "email",
      title: "Email us",
      value: email,
      hint: "Include your order or invoice number so we can help faster.",
      href: `mailto:${email}`,
      actionLabel: "Send email",
      copyValue: email,
      icon: "mail",
    })
  }

  if (phone) {
    const href = toTelHref(phone)
    const whatsappHref = toWhatsAppHref(phone)
    if (href) {
      cards.push({
        id: "phone",
        title: "Call us / WhatsApp us",
        value: phone,
        hint: "Call or WhatsApp the support team about your order or account.",
        href,
        actionLabel: "Call now",
        copyValue: phone,
        icon: "phone",
        whatsappHref,
      })
    }
  }

  return cards
}

/**
 * Guests always see the default support cards.
 * After login, B2B portal contact settings win; if those are empty, use the same defaults.
 */
export const resolveContactCards = (
  isAuthenticated: boolean,
  pages: CompanyPagesContact | null | undefined,
): ContactCard[] => {
  if (!isAuthenticated) return GUEST_CONTACT_CARDS
  const settingsCards = contactCardsFromCompanyPages(pages)
  return settingsCards.length > 0 ? settingsCards : GUEST_CONTACT_CARDS
}

export const readGuestCompanyUrl = (): string => {
  if (typeof window === "undefined") return ""
  try {
    const raw = sessionStorage.getItem("login_company")
    if (!raw) return ""
    const parsed = JSON.parse(raw) as { company_url?: unknown }
    return typeof parsed.company_url === "string" ? parsed.company_url.trim() : ""
  } catch {
    return ""
  }
}
