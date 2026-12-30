const normalizeSearchText = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

const compactSearchText = (value: string): string => normalizeSearchText(value).replace(/\s+/g, "")

/** Edit distance where swapping two neighbouring letters counts as one typo. */
const damerauLevenshtein = (left: string, right: string): number => {
  if (left === right) return 0
  if (!left.length) return right.length
  if (!right.length) return left.length

  const rows = left.length + 1
  const cols = right.length + 1
  const distance = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i++) distance[i][0] = i
  for (let j = 0; j < cols; j++) distance[0][j] = j

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1
      distance[i][j] = Math.min(
        distance[i - 1][j] + 1,
        distance[i][j - 1] + 1,
        distance[i - 1][j - 1] + cost
      )
      const swapped =
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      if (swapped) {
        distance[i][j] = Math.min(distance[i][j], distance[i - 2][j - 2] + 1)
      }
    }
  }

  return distance[left.length][right.length]
}

const similarity = (left: string, right: string): number => {
  if (!left || !right) return 0
  if (left === right) return 1
  if (right.includes(left) || left.includes(right)) {
    const shorter = Math.min(left.length, right.length)
    const longer = Math.max(left.length, right.length)
    return shorter / longer >= 0.6 ? 0.92 : shorter / longer
  }
  const distance = damerauLevenshtein(left, right)
  const longest = Math.max(left.length, right.length)
  return longest === 0 ? 0 : 1 - distance / longest
}

/** 0–1 score for how closely `fields` match a search query. */
export const fuzzySearchScore = (query: string, fields: Array<string | null | undefined>): number => {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return 0

  const haystack = normalizeSearchText(fields.filter(Boolean).join(" "))
  if (!haystack) return 0
  if (haystack.includes(normalizedQuery)) return 1

  const compactQuery = compactSearchText(query)
  const compactHaystack = compactSearchText(haystack)
  if (compactHaystack.includes(compactQuery)) return 0.98

  const queryTokens = normalizedQuery.split(" ").filter(Boolean)
  const haystackTokens = haystack.split(" ").filter(Boolean)
  if (queryTokens.length === 0 || haystackTokens.length === 0) return 0

  let total = 0
  for (const queryToken of queryTokens) {
    let best = similarity(queryToken, compactHaystack)
    for (const haystackToken of haystackTokens) {
      best = Math.max(best, similarity(queryToken, haystackToken))
    }
    total += best
  }

  return total / queryTokens.length
}

export const FUZZY_MATCH_THRESHOLD = 0.68

export const itemMatchesFuzzyQuery = (
  query: string,
  fields: Array<string | null | undefined>
): boolean => fuzzySearchScore(query, fields) >= FUZZY_MATCH_THRESHOLD

/** Broader keys to try when the exact search returns nothing. */
export const fuzzyFallbackKeys = (term: string): string[] => {
  const normalized = term.trim().toLowerCase()
  const keys: string[] = []
  const push = (key: string) => {
    const next = key.trim()
    if (next.length < 3 || next === normalized || keys.includes(next)) return
    keys.push(next)
  }

  // "blcak" does not contain "black", so also try neighbouring letter swaps.
  const compact = normalized.replace(/\s+/g, "")
  const swaps: string[] = []
  for (let index = 0; index < compact.length - 1; index++) {
    swaps.push(
      compact.slice(0, index) +
        compact[index + 1] +
        compact[index] +
        compact.slice(index + 2)
    )
  }
  swaps.slice(0, 3).forEach(push)

  const tokens = normalized.split(/\s+/).filter((token) => token.length >= 3)
  tokens
    .slice()
    .sort((left, right) => right.length - left.length)
    .forEach(push)

  if (normalized.length >= 4) push(normalized.slice(0, 4))
  push(normalized.slice(0, 3))
  return keys.slice(0, 6)
}

export const searchItemFields = (item: Record<string, unknown>): string[] =>
  [item.item_name, item.item_code, item.name, item.brand, item.item_group]
    .map((value) => (typeof value === "string" ? value : ""))
    .filter(Boolean)

export const rankSearchItems = <T extends Record<string, unknown>>(
  items: T[],
  query: string
): T[] =>
  items
    .map((item, index) => ({
      item,
      index,
      score: fuzzySearchScore(query, searchItemFields(item)),
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((row) => row.item)
