import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { HeroCarousel } from "@/components/hero-carousel"

const html = renderToStaticMarkup(
  createElement(HeroCarousel, {
    banners: [{ image: "/a.jpg", title: "Light slide", subtitle: "Sub", theme: "light" as const, highlights: [{ label: "H" }] }],
  })
)
const css = readFileSync("app/home.css", "utf8")

describe("hero and tile text stays readable (BUG-14)", () => {
  it("keeps the home heading colour off the hero title", () => {
    expect(html).toContain("hm-hero-title")
    expect(css).toContain(".hm h2:not(.hm-hero-title)")
  })

  it("uses fixed dark text on a light slide, not theme colours", () => {
    expect(html).not.toContain("text-foreground")
    expect(html).not.toContain("text-muted-foreground")
  })

  it("lets the tile colour beat the generic link colour", () => {
    expect(css).toContain(".hm a.hm-tile")
  })

  it("drops the extra copy on phones so the button fits", () => {
    expect(html).toMatch(/<ul class="[^"]*hidden sm:flex/)
  })
})
