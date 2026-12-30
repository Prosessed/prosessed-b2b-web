export type SearchPanelState = "loading" | "results" | "error" | "empty"

/** A failed search must not read as "no results". */
export const searchPanelState = (args: {
  pending: boolean
  error: unknown
  count: number
}): SearchPanelState => {
  if (args.pending) return "loading"
  if (args.count > 0) return "results"
  return args.error ? "error" : "empty"
}
