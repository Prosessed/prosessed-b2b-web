import type { AuthUser, Company, LoginResponse } from "./types"

const asTrimmedString = (value: unknown): string => {
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return ""
}

/**
 * Map a Frappe login payload to the client-safe profile + server-only sid.
 * Never persist api_key / api_secret — they are discarded here.
 */
export function mapLoginResponseToSession(
  response: LoginResponse,
  company: Company
): { user: AuthUser; sid: string } {
  const m = response.message
  const email = asTrimmedString(m.email) || asTrimmedString(m.username)
  const username = asTrimmedString(m.username) || email
  const customerId = asTrimmedString(m.customer_id)
  const fullName =
    asTrimmedString(response.full_name) || username || email

  const sid = asTrimmedString(m.sid)
  if (!sid) {
    throw new Error("Login response missing session id")
  }
  if (!email) {
    throw new Error("Login response missing email")
  }
  if (!customerId) {
    throw new Error("Login response missing customer id")
  }

  return {
    sid,
    user: {
      email,
      fullName,
      username,
      companyName: asTrimmedString(m.company) || company.company_name,
      salesPerson: asTrimmedString(m.sales_person),
      customerId,
      isCustomer: Boolean(m.is_customer),
      defaultWarehouse: asTrimmedString(m.default_warehouse),
      defaultPaymentTerm: asTrimmedString(m.default_payment_term),
      defaultCurrency: asTrimmedString(m.default_currency),
      companyUrl: company.company_url,
      disablePriceEdit: m.company_custom_disable_price_edit === 1,
      disableDiscountApply: m.company_custom_disable_discount_apply === 1,
    },
  }
}
