import { isAllowedProsessedOrigin } from "@/lib/utils/tenant-url"

const LEGACY_KEYS = ["prosessed_auth", "prosessed_session", "auth-storage"] as const

const PURGE_FLAG = "prosessed_legacy_purged_v1"

type LegacyCreds = {
  sid?: string
  companyUrl?: string
}

const readJson = (raw: string | null): unknown => {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const extractFromProsessedAuth = (value: unknown): LegacyCreds => {
  if (!value || typeof value !== "object") return {}
  const obj = value as Record<string, unknown>
  return {
    sid: typeof obj.sid === "string" ? obj.sid.trim() : undefined,
    companyUrl: typeof obj.companyUrl === "string" ? obj.companyUrl.trim() : undefined,
  }
}

const extractFromAuthStorage = (value: unknown): LegacyCreds => {
  if (!value || typeof value !== "object") return {}
  const state = (value as { state?: Record<string, unknown> }).state
  if (!state || typeof state !== "object") return {}
  const user = state.user
  const companyUrl =
    user && typeof user === "object" && typeof (user as { companyUrl?: unknown }).companyUrl === "string"
      ? String((user as { companyUrl: string }).companyUrl).trim()
      : undefined
  return {
    sid: typeof state.sid === "string" ? state.sid.trim() : undefined,
    companyUrl,
  }
}

const clearLegacyLocalStorage = () => {
  for (const key of LEGACY_KEYS) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }
}

/**
 * Detect old localStorage auth, revoke upstream (best effort), and wipe secrets
 * from the browser. Returns true when legacy data was present (caller should
 * treat the user as logged out).
 */
export const purgeLegacySession = async (): Promise<boolean> => {
  if (typeof window === "undefined") return false

  try {
    if (sessionStorage.getItem(PURGE_FLAG) === "1") {
      // Still wipe keys in case something rewrote them in this tab.
      clearLegacyLocalStorage()
      return false
    }
  } catch {
    /* sessionStorage may be blocked */
  }

  let found = false
  let sid: string | undefined
  let companyUrl: string | undefined

  try {
    for (const key of LEGACY_KEYS) {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      found = true
      const parsed = readJson(raw)
      const creds =
        key === "auth-storage"
          ? extractFromAuthStorage(parsed)
          : key === "prosessed_session"
            ? {
                sid:
                  parsed &&
                  typeof parsed === "object" &&
                  typeof (parsed as { sid?: unknown }).sid === "string"
                    ? String((parsed as { sid: string }).sid).trim()
                    : undefined,
              }
            : extractFromProsessedAuth(parsed)

      if (!sid && creds.sid) sid = creds.sid
      if (!companyUrl && creds.companyUrl) companyUrl = creds.companyUrl
    }
  } catch {
    found = true
  }

  try {
    if (sid && companyUrl && isAllowedProsessedOrigin(companyUrl)) {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 4000)
      try {
        await fetch("/api/auth/legacy-logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sid, companyUrl }),
          credentials: "same-origin",
          signal: controller.signal,
        })
      } catch {
        /* best effort */
      } finally {
        window.clearTimeout(timer)
      }
    } else if (found) {
      // Still ask the server to clear any legacy HttpOnly cookie.
      try {
        await fetch("/api/auth/legacy-logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
          credentials: "same-origin",
        })
      } catch {
        /* best effort */
      }
    }
  } finally {
    clearLegacyLocalStorage()
    try {
      sessionStorage.setItem(PURGE_FLAG, "1")
    } catch {
      /* ignore */
    }
  }

  return found
}
