/** Calendar date in the user's timezone, as YYYY-MM-DD. */
export const toLocalISODate = (date: Date = new Date()): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Local calendar date `days` before `from`, as YYYY-MM-DD. */
export const toLocalISODateDaysAgo = (days: number, from: Date = new Date()): string => {
  const date = new Date(from)
  date.setDate(date.getDate() - days)
  return toLocalISODate(date)
}

/** Local calendar date `days` after an ISO YYYY-MM-DD (or today). */
export const toLocalISODateDaysAfter = (
  days: number,
  fromIso: string | Date = new Date()
): string => {
  const date =
    typeof fromIso === "string" && /^\d{4}-\d{2}-\d{2}/.test(fromIso)
      ? new Date(
          Number(fromIso.slice(0, 4)),
          Number(fromIso.slice(5, 7)) - 1,
          Number(fromIso.slice(8, 10))
        )
      : new Date(fromIso)
  date.setDate(date.getDate() + days)
  return toLocalISODate(date)
}

/**
 * Parse API / ISO date strings without UTC day-shift for YYYY-MM-DD values.
 */
export const parseDisplayDate = (dateStr: string | null | undefined): Date | null => {
  if (!dateStr) return null
  const day = String(dateStr).trim().slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const [y, m, d] = day.split("-").map(Number)
    const local = new Date(y, m - 1, d)
    return Number.isNaN(local.getTime()) ? null : local
  }
  const parsed = new Date(dateStr)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Portal-wide display date: `13 Nov 2026`.
 */
export const formatDate = (
  dateStr: string | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string => {
  const d = parseDisplayDate(dateStr)
  if (!d) return "—"
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
  })
}
