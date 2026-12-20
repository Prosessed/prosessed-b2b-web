import { describe, expect, it } from "vitest"
import { parseItemAboutBullets } from "@/lib/item-detail/about"

describe("parseItemAboutBullets", () => {
  it("reads list items from HTML", () => {
    expect(
      parseItemAboutBullets(
        "<ul><li>Single origin dates</li><li>Store in a cool place</li></ul>",
        "Premium Dates"
      )
    ).toEqual(["Single origin dates", "Store in a cool place"])
  })

  it("uses one bullet for plain paragraph text", () => {
    expect(
      parseItemAboutBullets("<p>Rich in fiber and natural sweetness.</p>", "Dates Box")
    ).toEqual(["Rich in fiber and natural sweetness."])
  })

  it("keeps a single line even if it matches the title", () => {
    expect(parseItemAboutBullets("Dates Box", "Dates Box")).toEqual(["Dates Box"])
  })

  it("splits a paragraph into sentence bullets", () => {
    expect(
      parseItemAboutBullets(
        "Packed fresh. Keep refrigerated. Ready to cook.",
        "Chopped Spinach"
      )
    ).toEqual(["Packed fresh.", "Keep refrigerated.", "Ready to cook."])
  })
})