import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import ProductDetailPage from "@/app/products/[id]/page"

const state = vi.hoisted(() => ({ product: {} as Record<string, unknown> }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "A1" }),
  useRouter: () => ({ back: () => {}, push: () => {} }),
}))
vi.mock("@/lib/api/hooks", () => ({
  useItemDetails: () => ({ data: state.product }),
  useItemPricingRules: () => ({ data: [] }),
  useMostBoughtItems: () => ({ data: null }),
  useWarehousesByCustomerBranch: () => ({ data: { default_warehouse: "W" } }),
}))
vi.mock("@/lib/cart/context", () => ({ useCartContext: () => ({ cart: null }) }))
vi.mock("@/lib/auth/context", () => ({
  useAuth: () => ({ user: { customerId: "C1", defaultCurrency: "AUD" } }),
}))
vi.mock("@/components/wishlist/wishlist-button", () => ({ WishlistButton: () => null }))
vi.mock("@/components/item-detail/product-gallery", () => ({ ProductGallery: () => null }))
vi.mock("@/components/item-detail/item-related-sections", () => ({ ItemRelatedSections: () => null }))

const render = () => renderToStaticMarkup(createElement(ProductDetailPage))
const base = {
  item_code: "A1",
  item_name: "Alpha",
  default_sales_uom: "Unit",
  uoms: [{ uom: "Unit", price_list_rate: 100 }],
}

describe("product page GST", () => {
  it("shows the price list rate, leaving GST to the cart", () => {
    state.product = { ...base, gst_rate: 10 }
    const html = render()
    expect(html).toContain("100.00")
    expect(html).not.toContain("110.00")
    expect(html).not.toContain("Ex GST")
    expect(html).not.toContain("Inc GST")
    expect(html).not.toContain("incl. GST")
  })
})
