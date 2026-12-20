type AllProductsEmptyProps = {
  /** Search empty → bag+lens; filter/browse empty → empty box */
  variant?: "search" | "filters"
}

export const AllProductsEmpty = ({
  variant = "filters",
}: AllProductsEmptyProps) => {
  const src =
    variant === "search"
      ? "/illustrations/no-products-search.svg"
      : "/illustrations/no-products-box.svg"
  const alt =
    variant === "search"
      ? "No products match your search"
      : "No products found"

  return (
    <div className="ap-empty" role="status" aria-live="polite">
      <img className="ap-empty-art" src={src} alt={alt} width={200} height={160} />
      <p className="ap-empty-title">No products found.</p>
      <p className="ap-empty-hint">
        {variant === "search"
          ? "Try a different search term or clear filters."
          : "Try adjusting or clearing your filters."}
      </p>
    </div>
  )
}
