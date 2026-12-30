/** True for a real calendar date written as YYYY-MM-DD. */
export const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** Error text for a reversed order-date filter, or null when it can be requested. */
export const getDateRangeError = (from: string, to: string): string | null =>
  from && to && from > to ? "From date must be on or before To date" : null

export const getStatementRangeError = (start: string, end: string): string | null => {
  if (!start || !end) return "Please select both start and end dates"
  return start > end ? "Start date must be before end date" : null
}
