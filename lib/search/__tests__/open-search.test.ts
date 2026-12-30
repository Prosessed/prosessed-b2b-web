import { describe, expect, it } from "vitest"
import { brandTilesFromListing, openSearchSections } from "../open-search"

describe("open search sections", () => {
  it("shows recent searches and usuals when both exist", () => {
    expect(openSearchSections({ recentCount: 5, usualCount: 3 })).toEqual({
      recent: true,
      usuals: true,
      categories: false,
      brands: false,
    })
  })

  it("moves usuals up and adds categories when there is no history", () => {
    expect(openSearchSections({ recentCount: 0, usualCount: 4 })).toEqual({
      recent: false,
      usuals: true,
      categories: true,
      brands: false,
    })
  })

  it("shows categories and brands when there are no usuals", () => {
    expect(openSearchSections({ recentCount: 0, usualCount: 0 })).toEqual({
      recent: false,
      usuals: false,
      categories: true,
      brands: true,
    })
  })

  it("keeps recent searches when a new account has no usuals", () => {
    expect(openSearchSections({ recentCount: 2, usualCount: 0 })).toEqual({
      recent: true,
      usuals: false,
      categories: true,
      brands: true,
    })
  })
})

describe("brand tiles", () => {
  it("reads brand names and keeps an image only when the payload has one", () => {
    expect(
      brandTilesFromListing([
        { Daawat: 4 },
        { name: "Fortune", count: 2, image: "/files/fortune.png" },
        { name: "None", count: 1 },
      ])
    ).toEqual([
      { name: "Daawat" },
      { name: "Fortune", image: "/files/fortune.png" },
    ])
  })
})
