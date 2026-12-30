import { cn } from "@/lib/utils"

type PortalWordmarkProps = {
  name: string
  className?: string
  size?: "header" | "footer"
  showRestOnMobile?: boolean
}

export const PortalWordmark = ({
  name,
  className,
  size = "header",
  showRestOnMobile = false,
}: PortalWordmarkProps) => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const lead = words[0] ?? name
  const rest = words.slice(1).join(" ")
  const mark = lead.slice(0, 1).toUpperCase()
  const isFooter = size === "footer"

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span
        aria-hidden
        className={cn(
          "grid shrink-0 place-items-center rounded-md bg-primary font-sans font-bold leading-none text-white",
          isFooter ? "h-8 w-8 text-sm" : "h-7 w-7 text-xs sm:h-8 sm:w-8 sm:text-sm"
        )}
      >
        {mark}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-baseline gap-1.5 font-sans tracking-tight",
          isFooter ? "text-2xl" : "text-lg sm:text-xl"
        )}
      >
        <span className="font-bold text-foreground">{lead}</span>
        {rest ? (
          <span
            className={cn(
              "truncate font-medium text-muted-foreground",
              !isFooter && !showRestOnMobile && "hidden sm:inline"
            )}
          >
            {rest}
          </span>
        ) : null}
      </span>
    </span>
  )
}
