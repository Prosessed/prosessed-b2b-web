export const RECENT_SEARCH_LIMIT = 8

export type RecentSearchStore = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export type RecentSearchLogin = {
  email: string
  customerId: string
  companyUrl: string
}

/** History is stored against this login so a shared browser does not mix accounts. */
export const recentSearchStorageKey = (login: RecentSearchLogin): string => {
  const company = login.companyUrl.trim().toLowerCase()
  const customer = login.customerId.trim()
  const email = login.email.trim().toLowerCase()
  return `prosessed-recent-searches:${company}:${customer}:${email}`
}

const normalizeTerm = (value: string): string => value.replace(/\s+/g, " ").trim()

export const readRecentSearches = (
  store: RecentSearchStore,
  login: RecentSearchLogin
): string[] => {
  const raw = store.getItem(recentSearchStorageKey(login))
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const terms: string[] = []
    for (const entry of parsed) {
      if (typeof entry !== "string") continue
      const term = normalizeTerm(entry)
      if (!term) continue
      const key = term.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      terms.push(term)
      if (terms.length >= RECENT_SEARCH_LIMIT) break
    }
    return terms
  } catch {
    return []
  }
}

export const rememberRecentSearch = (
  store: RecentSearchStore,
  login: RecentSearchLogin,
  value: string
): string[] => {
  const term = normalizeTerm(value)
  if (!term) return readRecentSearches(store, login)

  const next = [
    term,
    ...readRecentSearches(store, login).filter(
      (existing) => existing.toLowerCase() !== term.toLowerCase()
    ),
  ].slice(0, RECENT_SEARCH_LIMIT)

  store.setItem(recentSearchStorageKey(login), JSON.stringify(next))
  return next
}

export const clearRecentSearches = (
  store: RecentSearchStore,
  login: RecentSearchLogin
): void => {
  store.removeItem(recentSearchStorageKey(login))
}
