/** Neutral white missing-image tile used across portal product thumbs. */
export const ProductImagePlaceholder = ({
  className = "ph",
  size = 28,
}: {
  className?: string
  size?: number
}) => (
  <span className={className} aria-hidden>
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M21 8l-9-5-9 5v8l9 5 9-5z" strokeLinejoin="round" />
      <path d="M3.3 7.5 12 12.5l8.7-5M12 12.5V21" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
)
