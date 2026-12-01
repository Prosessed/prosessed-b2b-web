"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronDown, Mail, Smartphone, UserRound } from "lucide-react"
import type { CountryDialCode } from "@/lib/constants/countries"
import { COUNTRY_DIAL_CODES, DEFAULT_COUNTRY_ISO2 } from "@/lib/constants/countries"
import { cn } from "@/lib/utils"
import { CountryCodePicker } from "@/components/login/country-code-picker"
import { CountryFlag } from "@/components/login/country-flag"
import {
  loginErrorClass,
  loginFieldClass,
  loginFieldInputClass,
} from "@/components/login/login-tokens"

export type IdentifierMode = "empty" | "email" | "mobile"

const DEFAULT_COUNTRY =
  COUNTRY_DIAL_CODES.find((c) => c.iso2 === DEFAULT_COUNTRY_ISO2) ?? COUNTRY_DIAL_CODES[1]

const detectMode = (value: string): IdentifierMode => {
  const trimmed = value.trim()
  if (!trimmed) return "empty"
  if (/^[+\d][\d\s()-]*$/.test(trimmed)) return "mobile"
  return "email"
}

const matchCountryFromPlus = (raw: string): CountryDialCode | undefined => {
  const compact = raw.replace(/\s/g, "")
  return [...COUNTRY_DIAL_CODES]
    .sort((a, b) => b.dialCode.length - a.dialCode.length)
    .find((c) => compact.startsWith(c.dialCode))
}

type IdentifierFieldProps = {
  id?: string
  value: string
  country: CountryDialCode
  error?: string
  disabled?: boolean
  onValueChange: (value: string) => void
  onCountryChange: (country: CountryDialCode) => void
  onModeChange?: (mode: IdentifierMode) => void
  onClearError?: () => void
}

export const IdentifierField = ({
  id = "identifier",
  value,
  country,
  error,
  disabled,
  onValueChange,
  onCountryChange,
  onModeChange,
  onClearError,
}: IdentifierFieldProps) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const mode = detectMode(value)
  const anchorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    onModeChange?.(mode)
  }, [mode, onModeChange])

  const handleInputChange = (raw: string) => {
    onClearError?.()
    const trimmed = raw.trim()
    if (trimmed.startsWith("+")) {
      const match = matchCountryFromPlus(trimmed)
      if (match) {
        onCountryChange(match)
        onValueChange(trimmed.replace(/\s/g, "").slice(match.dialCode.length))
        return
      }
    }
    onValueChange(raw)
  }

  const placeholder =
    mode === "mobile" ? "Mobile number" : "you@company.com or mobile"

  return (
    <div className="text-left">
      <label
        htmlFor={id}
        className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
      >
        Email or mobile number
      </label>
      <div ref={anchorRef} className="relative">
        <div className={cn(loginFieldClass({ error: Boolean(error) }), mode === "mobile" && "gap-0")}>
          <span
            className={cn(
              "grid shrink-0 place-items-center text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]",
              error && "group-focus-within:text-[#5B6675] dark:group-focus-within:text-[#9AA3AF]",
              mode === "mobile" && "mr-3"
            )}
            aria-hidden
          >
            {mode === "email" ? (
              <Mail className="h-[22px] w-[22px]" strokeWidth={2} />
            ) : mode === "mobile" ? (
              <Smartphone className="h-5 w-5" strokeWidth={2} />
            ) : (
              <UserRound className="h-5 w-5" strokeWidth={2} />
            )}
          </span>

          {mode === "mobile" && (
            <button
              type="button"
              disabled={disabled}
              aria-haspopup="listbox"
              aria-expanded={pickerOpen}
              aria-label="Country code"
              className={cn(
                "mr-3 inline-flex h-[34px] shrink-0 items-center gap-2 border-0 border-r-[1.5px] border-[#DDE2E8] dark:border-[#3A4540]",
                "bg-transparent py-1.5 pr-3 pl-0 text-[17px] font-semibold text-[#1A2330] dark:text-[#F2F5F2]",
                "focus-visible:rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
                "disabled:cursor-not-allowed disabled:opacity-60"
              )}
              onClick={() => setPickerOpen((prev) => !prev)}
            >
              <CountryFlag
                iso2={country.iso2}
                name={country.name}
                fallbackColor={country.color}
              />
              <span>{country.dialCode}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#5B6675] dark:text-[#9AA3AF]" aria-hidden />
            </button>
          )}

          <input
            id={id}
            name="identifier"
            // Mobile mode must not use username autocomplete — Chrome Android
            // otherwise shows the black password-manager bar above the keyboard.
            type={mode === "mobile" ? "tel" : "text"}
            autoComplete={mode === "mobile" ? "tel-national" : "username"}
            inputMode={mode === "mobile" ? "tel" : "email"}
            placeholder={placeholder}
            value={value}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={loginFieldInputClass}
            onChange={(e) => handleInputChange(e.target.value)}
          />
        </div>

        <CountryCodePicker
          open={pickerOpen}
          selected={country}
          anchorRef={anchorRef}
          onClose={(refocus = true) => {
            setPickerOpen(false)
            if (refocus) {
              window.setTimeout(() => document.getElementById(id)?.focus(), 0)
            }
          }}
          onSelect={(next) => {
            onCountryChange(next)
            setPickerOpen(false)
            window.setTimeout(() => document.getElementById(id)?.focus(), 0)
          }}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} className={loginErrorClass} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export { DEFAULT_COUNTRY, detectMode }
