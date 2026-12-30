import { describe, expect, it } from "vitest"
import {
  fuzzyFallbackKeys,
  fuzzySearchScore,
  itemMatchesFuzzyQuery,
  rankSearchItems,
} from "../fuzzy"

describe("fuzzy search", () => {
  it("scores a close misspelling above the match threshold", () => {
    expect(itemMatchesFuzzyQuery("chikpeas", ["AFG ROASTED CHICKPEAS 9 KG"])).toBe(true)
    expect(fuzzySearchScore("chikpeas", ["CHICKPEAS"])).toBeGreaterThan(0.8)
  })

  it("does not treat an unrelated name as a match", () => {
    expect(itemMatchesFuzzyQuery("chikpeas", ["Hot Chilli Powder"])).toBe(false)
  })

  it("ranks the closer name first", () => {
    const ranked = rankSearchItems(
      [
        { item_name: "Hot Chilli Powder", item_code: "A" },
        { item_name: "IR Roasted Chickpeas", item_code: "B" },
      ],
      "chickpeas"
    )
    expect(ranked[0]?.item_code).toBe("B")
  })

  it("treats swapped letters as the intended word", () => {
    expect(itemMatchesFuzzyQuery("blcak", ["BLACK EYE BEANS 12X1KG"])).toBe(true)
    expect(fuzzyFallbackKeys("blcak")).toContain("black")
  })

  it("builds shorter fallback keys for a missed query", () => {
    expect(fuzzyFallbackKeys("chikpeas")).toEqual(
      expect.arrayContaining(["chik", "chi"])
    )
  })
})
