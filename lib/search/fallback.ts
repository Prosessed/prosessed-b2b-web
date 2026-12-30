/** The backend rate-limits (417), so keep the fan-out small. */
const FALLBACK_CONCURRENCY = 2

/**
 * Run fallback search keys in small parallel batches, handing results over in key
 * order. `collect` returns true once there are enough hits. Throws only when
 * every attempted key failed.
 */
export const runFallbackSearches = async <T>(
  keys: string[],
  search: (key: string) => Promise<T[]>,
  collect: (rows: T[]) => boolean
): Promise<void> => {
  let succeeded = 0
  let failure: unknown
  for (let i = 0; i < keys.length; i += FALLBACK_CONCURRENCY) {
    const batch = await Promise.allSettled(keys.slice(i, i + FALLBACK_CONCURRENCY).map(search))
    let enough = false
    for (const result of batch) {
      if (result.status === "rejected") {
        failure = result.reason
        continue
      }
      succeeded += 1
      enough = collect(result.value) || enough
    }
    if (enough) break
  }
  if (succeeded === 0 && failure) throw failure
}
