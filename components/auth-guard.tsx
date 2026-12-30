"use client"

import { useAuth } from "@/lib/auth/context"
import { useRouter, usePathname } from "next/navigation"
import { useEffect, type ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"

const PUBLIC_ROUTES = [
  "/login",
  "/login/password",
  "/login/otp",
  "/login/mobile-otp",
  "/login/forgot-password",
  "/signup",
  "/contact",
  "/privacy",
  "/terms",
]

/** Real app routes that require a session. Unknown paths render the 404 page. */
const PROTECTED_PREFIXES = [
  "/products",
  "/orders",
  "/cart",
  "/return-requests",
  "/statements",
  "/account",
  "/wishlist",
  "/my-accounts",
  "/sales-orders",
  "/category",
]

const isPublicRoute = (pathname: string) => PUBLIC_ROUTES.includes(pathname)

const isProtectedPath = (pathname: string) => {
  if (isPublicRoute(pathname)) return false
  if (pathname === "/") return true
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const requiresAuth = isProtectedPath(pathname)

  useEffect(() => {
    if (!isLoading && !isAuthenticated && requiresAuth) {
      router.push("/login")
    }
  }, [isLoading, isAuthenticated, requiresAuth, router])

  if (isLoading && requiresAuth) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-[1240px] flex-col gap-4 px-7 py-8" aria-busy="true" aria-live="polite">
        <Skeleton className="h-8 w-48" aria-label="Loading session" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  // Public routes, authenticated users, or unknown routes (404)
  if (isAuthenticated || isPublicRoute(pathname) || !requiresAuth) {
    return <>{children}</>
  }

  return null
}
