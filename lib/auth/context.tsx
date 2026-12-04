"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { mutate as swrMutate } from "swr"
import { setApiBaseUrl, setUnauthorizedHandler } from "../api/client"
import { validateOrderitSession } from "../api/orderit-settings"
import { purgeLegacySession } from "./legacy-session"
import type { AuthUser } from "./types"

const LOGIN_PATH = "/login"

const PUBLIC_ROUTE_PREFIXES = [
  "/login",
  "/signup",
  "/contact",
  "/privacy",
  "/terms",
]

const isPublicRoute = (pathname: string) =>
  PUBLIC_ROUTE_PREFIXES.some((route) => pathname === route || pathname.startsWith(`${route}/`))

interface AuthContextType {
  user: AuthUser | null
  isLoading: boolean
  login: (user: AuthUser) => void
  logout: () => Promise<void>
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const clearClientCaches = async () => {
  try {
    await swrMutate(() => true, undefined, { revalidate: false })
  } catch {
    /* ignore */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const sessionExpiredInflight = useRef<Promise<void> | null>(null)

  const handleSessionExpired = useCallback(async () => {
    // Deduplicate: several SWR hooks can 401 at once after a bad/missing cookie.
    if (sessionExpiredInflight.current) return sessionExpiredInflight.current

    sessionExpiredInflight.current = (async () => {
      setUser(null)
      try {
        await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin",
        })
      } catch {
        /* best effort */
      }
      await clearClientCaches()

      if (typeof window !== "undefined" && !isPublicRoute(window.location.pathname)) {
        // Hard navigation clears in-memory client state after session expiry.
        window.location.assign(new URL(LOGIN_PATH, window.location.origin).href)
      }
    })().finally(() => {
      sessionExpiredInflight.current = null
    })

    return sessionExpiredInflight.current
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void handleSessionExpired()
    })
    return () => setUnauthorizedHandler(null)
  }, [handleSessionExpired])

  useEffect(() => {
    let cancelled = false

    const initAuth = async () => {
      // Force-logout path for browsers still holding old localStorage secrets.
      const hadLegacy = await purgeLegacySession()
      if (cancelled) return

      if (hadLegacy) {
        // Ensure any leftover HttpOnly cookies are cleared even if the
        // localStorage revoke call failed (force re-login after deploy).
        try {
          await fetch("/api/auth/logout", {
            method: "POST",
            credentials: "same-origin",
          })
        } catch {
          /* best effort */
        }
        setUser(null)
        await clearClientCaches()
        if (!cancelled) setIsLoading(false)
        return
      }

      try {
        const response = await fetch("/api/auth/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        })

        if (cancelled) return

        if (!response.ok) {
          setUser(null)
          setIsLoading(false)
          return
        }

        const data = (await response.json()) as { user?: AuthUser }
        const sessionUser = data.user
        if (!sessionUser?.companyUrl) {
          setUser(null)
          setIsLoading(false)
          return
        }

        try {
          setApiBaseUrl(sessionUser.companyUrl)
        } catch {
          setUser(null)
          await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(
            () => {}
          )
          if (!cancelled) setIsLoading(false)
          return
        }

        const sessionValid = await validateOrderitSession()
        if (cancelled) return

        if (!sessionValid) {
          await handleSessionExpired()
          setIsLoading(false)
          return
        }

        setUser(sessionUser)
      } catch {
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    void initAuth()

    return () => {
      cancelled = true
    }
  }, [handleSessionExpired])

  const login = (userData: AuthUser) => {
    setApiBaseUrl(userData.companyUrl)
    // Only drop pre-login guest banner caches — wiping every SWR key here used
    // to leave cart caches in a bad state for the first post-login session.
    void swrMutate(
      (key) => Array.isArray(key) && key[0] === "bannersAndDeals",
      undefined,
      { revalidate: false }
    )
    // Commit auth before login pages call router.push("/") so home/nav do not
    // mount one frame as a guest (empty banners/deals).
    flushSync(() => {
      setUser(userData)
    })
  }

  const logout = async () => {
    setUser(null)
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      })
    } catch {
      /* best effort — local state already cleared */
    }
    await clearClientCaches()
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within AuthProvider")
  }
  return context
}
