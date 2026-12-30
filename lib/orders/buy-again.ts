/**
 * Lines the shopper pays for. A $0 rate alone does not make a line free;
 * only the server's mark does.
 */
export const paidLines = <T extends { isFree?: boolean }>(lines: T[]): T[] =>
  lines.filter((line) => !line.isFree)

export const buyAgainMessage = (added: number, skippedNames: string[]): string => {
  const skipped = skippedNames.join(", ")
  if (!added) return `Nothing added. These items have no price: ${skipped}`
  const base = `${added} item${added > 1 ? "s" : ""} added to cart`
  return skipped ? `${base}. Skipped (no price): ${skipped}` : base
}
