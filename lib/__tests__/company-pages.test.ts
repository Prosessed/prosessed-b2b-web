import { describe, expect, it } from "vitest"
import {
  contactCardsFromCompanyPages,
  filledCompanyField,
  GUEST_CONTACT_CARDS,
  resolveContactCards,
  toTelHref,
} from "@/lib/company-pages"

describe("filledCompanyField", () => {
  it("keeps configured contact values", () => {
    expect(filledCompanyField(" aditya.s@prosessed.com ")).toBe("aditya.s@prosessed.com")
    expect(filledCompanyField(9507145307)).toBe("9507145307")
  })

  it("drops empty markers", () => {
    expect(filledCompanyField(null)).toBe("")
    expect(filledCompanyField("n/a")).toBe("")
  })
})

describe("contactCardsFromCompanyPages", () => {
  it("builds cards from B2B portal contact settings", () => {
    const cards = contactCardsFromCompanyPages({
      contact_us_email: "aditya.s@prosessed.com",
      contact_us_phone: "9507145307",
    })

    expect(cards).toEqual([
      expect.objectContaining({
        id: "email",
        value: "aditya.s@prosessed.com",
        href: "mailto:aditya.s@prosessed.com",
      }),
      expect.objectContaining({
        id: "phone",
        title: "Call us / WhatsApp us",
        value: "9507145307",
        href: "tel:9507145307",
        whatsappHref: "https://wa.me/9507145307",
      }),
    ])
  })

  it("omits contact cards when settings are empty", () => {
    expect(contactCardsFromCompanyPages({ contact_us_email: null, contact_us_phone: "" })).toEqual([])
  })
})

describe("resolveContactCards", () => {
  it("keeps the default care cards before login", () => {
    expect(resolveContactCards(false, { contact_us_email: "desk@example.com" })).toEqual(
      GUEST_CONTACT_CARDS,
    )
  })

  it("uses B2B portal contact settings after login", () => {
    const cards = resolveContactCards(true, {
      contact_us_email: "aditya.s@prosessed.com",
      contact_us_phone: "9507145307",
    })
    expect(cards.map((card) => card.value)).toEqual([
      "aditya.s@prosessed.com",
      "9507145307",
    ])
  })

  it("falls back to the default care cards when logged-in settings are empty", () => {
    expect(resolveContactCards(true, { contact_us_email: null, contact_us_phone: "" })).toEqual(
      GUEST_CONTACT_CARDS,
    )
    expect(resolveContactCards(true, null)).toEqual(GUEST_CONTACT_CARDS)
  })
})

describe("toTelHref", () => {
  it("strips spaces from a phone number", () => {
    expect(toTelHref("+61 473 933 034")).toBe("tel:+61473933034")
  })
})
