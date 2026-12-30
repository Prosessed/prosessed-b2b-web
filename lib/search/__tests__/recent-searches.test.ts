import { describe, expect, it } from "vitest"
import {
  clearRecentSearches,
  readRecentSearches,
  recentSearchStorageKey,
  rememberRecentSearch,
  type RecentSearchStore,
} from "../recent-searches"

const login = {
  email: "Akshay@Example.com",
  customerId: "CUS-02648",
  companyUrl: "https://dev.prosessed.com",
}

const memoryStore = (): RecentSearchStore => {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe("recent searches", () => {
  it("keys history to the signed-in login", () => {
    expect(recentSearchStorageKey(login)).toBe(
      "prosessed-recent-searches:https://dev.prosessed.com:CUS-02648:akshay@example.com"
    )
  })

  it("keeps the latest term first and ignores a repeat", () => {
    const store = memoryStore()
    rememberRecentSearch(store, login, "ghee")
    rememberRecentSearch(store, login, "toor dal")
    expect(rememberRecentSearch(store, login, " Ghee ")).toEqual(["Ghee", "toor dal"])
  })

  it("does not read another login's history", () => {
    const store = memoryStore()
    rememberRecentSearch(store, login, "salt")
    expect(
      readRecentSearches(store, {
        ...login,
        customerId: "CUS-OTHER",
      })
    ).toEqual([])
  })

  it("clears only the current login", () => {
    const store = memoryStore()
    rememberRecentSearch(store, login, "basmati 5kg")
    clearRecentSearches(store, login)
    expect(readRecentSearches(store, login)).toEqual([])
  })
})
