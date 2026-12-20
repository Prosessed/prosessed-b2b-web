"use client"

import { useAuth } from "@/lib/auth/context"
import { useRouter, usePathname } from "next/navigation"
import { useEffect, type ReactNode } from "react"
import { Building } from "lucide-react"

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
  "/quotes",
  "/return-requests",
  "/statements",
  "/account",
  "/my-accounts",
  "/my-invoices",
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
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center animate-pulse">
            <Building className="h-8 w-8 text-primary" />
          </div>
          <p className="text-sm text-muted-foreground font-medium">Loading session...</p>
        </div>
      </div>
    )
  }

  // Public routes, authenticated users, or unknown routes (404)
  if (isAuthenticated || isPublicRoute(pathname) || !requiresAuth) {
    return <>{children}</>
  }

  return null
}
