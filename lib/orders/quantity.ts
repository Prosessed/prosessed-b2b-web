export const MAX_LINE_QUANTITY = 99_999

/** Whole quantity between 1 and the line limit (or a lower `max`). */
export const clampQuantity = (value: number, max: number = MAX_LINE_QUANTITY): number => {
  if (!Number.isFinite(value)) return 1
  return Math.max(1, Math.min(Math.floor(value), Math.max(1, Math.min(max, MAX_LINE_QUANTITY))))
}

export const getReturnDateError = (date: string, today: string): string | null => {
  if (!date) return "Date of request is required."
  return date > today ? "Date of request cannot be in the future." : null
}
