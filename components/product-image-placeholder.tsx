/** Missing-image tile used when an item has no product photo. */
export const ProductImagePlaceholder = ({
  className = "ph",
}: {
  className?: string
  size?: number
}) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src="/no-image.svg" alt="" className={className} />
)
