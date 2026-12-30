import { describe, expect, it } from "vitest"
import { searchPanelState } from "@/lib/search/panel-state"
import { isSearchableTerm } from "@/lib/search/searchable"
import { runFallbackSearches } from "@/lib/search/fallback"

describe("BUG-34 failed search", () => {
  it("is an error, not an empty result", () => {
    expect(searchPanelState({ pending: false, error: new Error("500"), count: 0 })).toBe("error")
  })
  it("keeps results from an earlier success", () => {
    expect(searchPanelState({ pending: false, error: new Error("500"), count: 3 })).toBe("results")
  })
  it("reports loading and empty", () => {
    expect(searchPanelState({ pending: true, error: undefined, count: 0 })).toBe("loading")
    expect(searchPanelState({ pending: false, error: undefined, count: 0 })).toBe("empty")
  })
})

describe("BUG-20 client side of fuzzy search", () => {
  it("does not send terms with no letters or digits", () => {
    for (const term of ["& %", "%%%", "___", " / + "]) expect(isSearchableTerm(term)).toBe(false)
    for (const term of ["a1b", "घी", "50% off"]) expect(isSearchableTerm(term)).toBe(true)
  })

  it("runs at most two fallbacks at once and keeps key order", async () => {
    let active = 0
    let peak = 0
    const seen: string[] = []
    await runFallbackSearches(
      ["a", "b", "c", "d", "e"],
      async (key) => {
        active += 1
        peak = Math.max(peak, active)
        await new Promise((r) => setTimeout(r, key === "a" ? 15 : 1))
        active -= 1
        return [key]
      },
      (rows) => {
        seen.push(...rows)
        return false
      }
    )
    expect(peak).toBe(2)
    expect(seen).toEqual(["a", "b", "c", "d", "e"])
  })

  it("stops once enough hits are found", async () => {
    const asked: string[] = []
    await runFallbackSearches(["a", "b", "c"], async (k) => { asked.push(k); return [k] }, () => true)
    expect(asked).toEqual(["a", "b"])
  })

  it("tolerates one failure but reports when all fail", async () => {
    const hits: string[] = []
    await runFallbackSearches(
      ["a", "b"],
      async (k) => { if (k === "a") throw new Error("417"); return [k] },
      (rows) => { hits.push(...rows); return false }
    )
    expect(hits).toEqual(["b"])
    await expect(
      runFallbackSearches(["a", "b", "c"], async () => { throw new Error("500") }, () => false)
    ).rejects.toThrow("500")
  })
})
