"use client"

import { useRef, useState } from "react"
import { ChevronDown } from "lucide-react"
import type { CountryDialCode } from "@/lib/constants/countries"
import { COUNTRY_DIAL_CODES } from "@/lib/constants/countries"
import { cn } from "@/lib/utils"
import { CountryCodePicker } from "@/components/login/country-code-picker"
import { CountryFlag } from "@/components/login/country-flag"
import { loginErrorClass, loginFieldClass, loginFieldInputClass } from "@/components/login/login-tokens"

const PLACEHOLDERS: Record<string, string> = {
  IN: "98765 43210",
  AU: "412 345 678",
  NZ: "21 123 4567",
  AE: "50 123 4567",
  SG: "8123 4567",
  GB: "7400 123456",
  US: "201 555 0123",
  CA: "506 234 5678",
  MY: "12 345 6789",
  NP: "984 1234567",
  LK: "71 234 5678",
  ZA: "82 123 4567",
}

const matchCountryFromPlus = (raw: string): CountryDialCode | undefined => {
  const compact = raw.replace(/\s/g, "")
  return [...COUNTRY_DIAL_CODES]
    .sort((a, b) => b.dialCode.length - a.dialCode.length)
    .find((c) => compact.startsWith(c.dialCode))
}

type PhoneNumberFieldProps = {
  id?: string
  value: string
  country: CountryDialCode
  error?: string
  disabled?: boolean
  required?: boolean
  onValueChange: (value: string) => void
  onCountryChange: (country: CountryDialCode) => void
  onClearError?: () => void
}

export const PhoneNumberField = ({
  id = "phone",
  value,
  country,
  error,
  disabled,
  required,
  onValueChange,
  onCountryChange,
  onClearError,
}: PhoneNumberFieldProps) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)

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

  return (
    <div className="text-left">
      <label
        htmlFor={id}
        className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
      >
        Mobile number
        {required ? (
          <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
            *
          </span>
        ) : null}
      </label>
      <div ref={anchorRef} className="relative">
        <div className={cn(loginFieldClass({ error: Boolean(error) }), "gap-0")}>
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

          <input
            id={id}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={PLACEHOLDERS[country.iso2] ?? "Mobile number"}
            value={value}
            disabled={disabled}
            required={required}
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
