import { isValidPhoneNumber } from "libphonenumber-js"

/** Strips non-digits and a leading trunk 0 (e.g. AU 04xx → 4xx). */
export const normalizeLocalMobileDigits = (localNumber: string): string => {
  const digits = localNumber.replace(/\D/g, "")
  return digits.startsWith("0") ? digits.slice(1) : digits
}

/** Combines a dial code (e.g. "+61") with a local number into E.164 form. */
export function toE164(dialCode: string, localNumber: string): string {
  return `${dialCode}${normalizeLocalMobileDigits(localNumber)}`
}

export function isValidMobileNumber(e164: string): boolean {
  try {
    return isValidPhoneNumber(e164)
  } catch {
    return false
  }
}
