"use client"

import { WishlistSection } from "@/components/wishlist/wishlist-section"
import { useAuth } from "@/lib/auth/context"
import { useRouter } from "next/navigation"
import { useEffect } from "react"
import "../account/profile.css"

export default function WishlistPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated || !user) router.push("/login")
  }, [isLoading, isAuthenticated, user, router])

  if (isLoading || !user) {
    return (
      <div className="pf" aria-busy="true" aria-label="Loading wishlist">
        <section className="pf-band">
          <div className="pf-wrap">
            <div className="pf-wish-grid">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="pf-shimmer pf-shimmer-product" />
              ))}
            </div>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="pf">
      <section className="pf-band">
        <div className="pf-wrap">
          <WishlistSection layout="grid" />
        </div>
      </section>
    </div>
  )
}
