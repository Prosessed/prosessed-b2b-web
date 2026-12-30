"use client"

import { useAuth } from "@/lib/auth/context"
import { usePathname } from "next/navigation"
import useSWR from "swr"
import { apiClient } from "./client"

export type AccountCreditStatus = {
  company?: string | null
  effective_credit_limit?: number | null
  outstanding_for_credit_check?: number | null
  available_credit?: number | null
  credit_limit_exceeded?: boolean | null
}

export type AccountStatusResponse = {
  status?: string
  customer_id?: string
  credit_status?: AccountCreditStatus | null
  /** Customer.disabled from ERPNext. */
  disabled?: number | boolean | string | null
  /** Customer.is_frozen — set manually by an administrator. */
  is_frozen?: number | boolean | string | null
}

/** ERPNext check fields arrive as 1, "1", or true. */
export const isTruthyFlag = (value: unknown): boolean => {
  if (value === true || value === 1) return true
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()
    return normalized === "1" || normalized === "true" || normalized === "yes"
  }
  return false
}

/** Manual freeze on the Customer record. Credit-limit blocks are separate. */
export const isCustomerManuallyFrozen = (
  status: AccountStatusResponse | null | undefined
): boolean => isTruthyFlag(status?.is_frozen)

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export const unwrapAccountStatus = (response: unknown): AccountStatusResponse | null => {
  const root = asRecord(response)
  if (!root) return null
  const message = asRecord(root.message) ?? root
  if (message.status === "error") return null
  return message as AccountStatusResponse
}

export type CreditWidgetState =
  | { kind: "amount"; availableCredit: number }
  | { kind: "no-limit" }
  | { kind: "unavailable" }

/**
 * Credit widget state from account_status.
 * A missing or zero effective limit means the customer has no credit limit set,
 * and the API then returns available_credit as null.
 */
export const resolveCreditWidgetState = (
  status: AccountStatusResponse | null | undefined
): CreditWidgetState => {
  const credit = status?.credit_status
  if (!credit) return { kind: "unavailable" }

  const availableCredit = asFiniteNumber(credit.available_credit)
  if (availableCredit != null) return { kind: "amount", availableCredit }

  const effectiveLimit = asFiniteNumber(credit.effective_credit_limit)
  if (effectiveLimit == null || effectiveLimit <= 0) return { kind: "no-limit" }

  return { kind: "unavailable" }
}

export async function fetchAccountStatus(user: {
  customerId: string
  companyName?: string
}): Promise<AccountStatusResponse | null> {
  const params = new URLSearchParams({ customer_id: user.customerId })
  if (user.companyName) params.set("company", user.companyName)
  const response = await apiClient.request<unknown>(
    `/api/method/prosessed_orderit.orderit.account_status?${params.toString()}`,
    { method: "GET" }
  )
  const status = unwrapAccountStatus(response)
  // Throw so SWR keeps the last good value: an empty result would unlock a frozen account.
  if (!status) throw new Error("Could not check account status.")
  return status
}

export function useAccountStatus() {
  const { user } = useAuth()
  const pathname = usePathname()
  // Password success sets the session while the login page is still mounted.
  // Check account status on the home page, where the shimmer covers the wait.
  const waitingForHome =
    pathname.startsWith("/login") || pathname.startsWith("/signup")
  const key =
    user?.customerId && !waitingForHome
      ? (["accountStatus", user.customerId, user.companyName, user.companyUrl] as const)
      : null

  return useSWR(
    key,
    async () => {
      if (!user?.customerId) return null
      return fetchAccountStatus(user)
    },
    {
      revalidateOnFocus: true,
      dedupingInterval: 60_000,
    }
  )
}
