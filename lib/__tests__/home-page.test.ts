import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import HomePage from "@/app/page"

type Result = { data?: unknown; error?: unknown; isLoading?: boolean; isValidating?: boolean; mutate?: () => void }

const state = vi.hoisted(() => ({ results: {} as Record<string, unknown> }))
const result = (name: string): Result => ({ mutate: () => {}, ...(state.results[name] as Result) })

vi.mock("@/lib/api/hooks", () => ({
  useBannersAndDeals: () => result("banners"),
  useItems: () => result("items"),
  useMostBoughtItems: () => result("mostBought"),
  useTopSellingItems: () => result("topSelling"),
}))
vi.mock("@/lib/api/account-status", () => ({ useAccountStatus: () => ({ data: {} }) }))
vi.mock("@/lib/api/customer-summary", () => ({ useCustomerOrderSummary: () => ({ data: null }) }))
vi.mock("@/lib/auth/context", () => ({ useAuth: () => ({ user: { customerId: "C-1", fullName: "Test" } }) }))
vi.mock("@/lib/cart/context", () => ({ useCartContext: () => ({ cart: null }) }))
vi.mock("@/hooks/useItemGroupTree", () => ({ useItemGroupTree: () => result("categories") }))
vi.mock("@/hooks/useNewArrivals", () => ({ useNewArrivals: () => result("newArrivals") }))
vi.mock("@/hooks/useLastBoughtDates", () => ({ useLastBoughtDates: () => ({}) }))
vi.mock("@/components/hero-carousel", () => ({
  HeroCarousel: ({ banners }: { banners: unknown[] }) => createElement("pre", null, JSON.stringify(banners)),
}))
vi.mock("@/components/home/home-category-rail", () => ({ HomeCategoryRail: () => null }))
vi.mock("@/components/sticky-deal-cards", () => ({ StickyDealCards: () => null }))
vi.mock("@/components/home/home-product-card", () => ({
  HomeProductCard: ({ product, rank }: { product: { name: string }; rank?: number }) =>
    createElement("article", { "data-rank": rank }, product.name),
}))

const render = () => renderToStaticMarkup(createElement(HomePage))

const loaded = {
  banners: { data: { banners: [], deals: [] } },
  items: { data: { message: { items: [{ item_code: "A1", item_name: "Alpha", is_top_selling: 1 }] } } },
  mostBought: { data: { message: { items: [] } } },
  topSelling: { data: [] },
  categories: { data: [] },
  newArrivals: { data: { items: [] } },
}

beforeEach(() => {
  state.results = { ...loaded }
})

describe("home trade schemes (BUG-12)", () => {
  it("shows no scheme section, tile or claim when none are configured", () => {
    const html = render()
    expect(html).not.toContain("trade scheme")
    expect(html).not.toContain('id="schemes"')
    expect(html).not.toContain("Applied automatically")
    expect(html).not.toContain("Buy 1 Get 1")
  })

  it("shows configured schemes", () => {
    state.results.banners = { data: { banners: [], deals: [{ title: "Real scheme" }] } }
    const html = render()
    expect(html).toContain('id="schemes"')
    expect(html).toContain("1 trade scheme live")
  })

  it("does not invent marketing claims or features", () => {
    const html = render()
    for (const claim of ["Export Grade", "100% Natural", "by code or from a saved list"]) {
      expect(html).not.toContain(claim)
    }
  })
})

describe("home best sellers (BUG-10)", () => {
  it("shows the flagged items without ranks or a sales claim", () => {
    const html = render()
    expect(html).toContain("Alpha")
    expect(html).not.toContain("data-rank")
    expect(html).not.toContain("order most")
  })
})

describe("home load failures (BUG-31)", () => {
  const notice = "Some of this page could not be loaded."

  it("says so and offers Retry when a section has no data because it failed", () => {
    state.results.items = { error: new Error("500") }
    const html = render()
    expect(html).toContain(notice)
    expect(html).toContain("Retry")
  })

  it("stays quiet when cached data is still shown", () => {
    state.results.items = { ...loaded.items, error: new Error("500") }
    expect(render()).not.toContain(notice)
  })

  it("stays quiet when a section is simply empty", () => {
    expect(render()).not.toContain(notice)
  })
})
