"use client"

import { Heart } from "lucide-react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { getSavedListErrorMessage, type SavedListItem } from "@/lib/api/wishlist"
import { normalizeItemCode } from "@/lib/cart/utils"
import { cn } from "@/lib/utils"
import { useSavedList } from "@/lib/wishlist/context"

type WishlistButtonProps = {
  itemCode: string
  itemName: string
  variant?: "overlay" | "inline"
  className?: string
}

export const WishlistButton = ({
  itemCode,
  itemName,
  variant = "overlay",
  className,
}: WishlistButtonProps) => {
  const router = useRouter()
  const wishlist = useSavedList("wishlist")

  if (wishlist.status !== "ready" || !itemCode?.trim()) return null

  const saved = wishlist.has(itemCode)
  const label = saved ? `Remove ${itemName} from wishlist` : `Add ${itemName} to wishlist`
  const toastId = `wishlist-${itemCode}`

  const syncWishlist = (action: "add" | "remove", item?: SavedListItem) => {
    wishlist.update(itemCode, action, item).catch((error: unknown) => {
      toast.error(getSavedListErrorMessage(error, "Could not update your wishlist."), {
        id: toastId,
        action: undefined,
      })
    })
  }

  const handleClick = () => {
    if (saved) {
      const code = normalizeItemCode(itemCode)
      const existing = wishlist.items.find((item) => normalizeItemCode(item.item_code) === code)
      toast.message("Removed from wishlist", {
        id: toastId,
        action: { label: "Undo", onClick: () => syncWishlist("add", existing) },
      })
      syncWishlist("remove")
      return
    }
    toast.success("Added to wishlist", {
      id: toastId,
      action: { label: "View", onClick: () => router.push("/wishlist") },
    })
    syncWishlist("add")
  }

  const icon = (
    <Heart
      className={cn("h-4 w-4", saved && "fill-current text-rose-600")}
      aria-hidden="true"
    />
  )

  if (variant === "inline") {
    return (
      <button
        type="button"
        onClick={handleClick}
        aria-label={label}
        className={cn(
          "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:border-rose-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          className
        )}
      >
        {icon}
        {saved ? "In wishlist" : "Add to wishlist"}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={saved ? "Remove from wishlist" : "Add to wishlist"}
      className={cn(
        "absolute top-2 right-2 z-[6] grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-border bg-background/95 p-0 text-muted-foreground shadow-sm transition-colors hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className
      )}
    >
      {icon}
    </button>
  )
}
