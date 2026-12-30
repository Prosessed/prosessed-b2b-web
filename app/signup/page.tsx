"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, Mail, ShieldCheck, UserRound } from "lucide-react"
import {
  apiClient,
  ApiError,
  type B2bRegistrationPayload,
} from "@/lib/api/client"
import type { CountryDialCode } from "@/lib/constants/countries"
import { toE164, normalizeLocalMobileDigits } from "@/lib/utils/phone"
import { cn } from "@/lib/utils"
import { useBrandOptional } from "@/components/brand-provider"
import { useAuth } from "@/lib/auth/context"
import { LoginBox, LoginPrimaryButton } from "@/components/login/login-box"
import { PhoneNumberField } from "@/components/login/phone-number-field"
import { DEFAULT_COUNTRY } from "@/components/login/identifier-field"
import { StoreAuthBackdrop } from "@/components/login/store-auth-backdrop"
import { LoginTradeBackdrop } from "@/components/login/login-trade-backdrop"
import {
  loginErrorClass,
  loginFieldClass,
  loginFieldInputClass,
  loginHelpClass,
  loginLinkClass,
} from "@/components/login/login-tokens"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

type FieldErrors = {
  contact_person?: string
  email?: string
  phone?: string
}

const formatApiMessage = (msg: unknown): string => {
  if (msg == null) return ""
  if (typeof msg === "string") return msg
  if (typeof msg === "object" && msg !== null && "message" in msg) {
    const inner = (msg as { message?: unknown }).message
    if (typeof inner === "string") return inner
  }
  try {
    return JSON.stringify(msg)
  } catch {
    return ""
  }
}

export default function SignUpPage() {
  const brand = useBrandOptional()
  const isStoreAuth = Boolean(brand?.features.loginHighlights)
  const router = useRouter()
  const { isAuthenticated, isLoading: authLoading } = useAuth()

  useEffect(() => {
    if (authLoading || !isAuthenticated) return
    router.replace("/")
  }, [authLoading, isAuthenticated, router])

  const [contactPerson, setContactPerson] = useState("")
  const [email, setEmail] = useState("")
  const [phoneLocal, setPhoneLocal] = useState("")
  const [country, setCountry] = useState<CountryDialCode>(DEFAULT_COUNTRY)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [submittedEmail, setSubmittedEmail] = useState("")

  const contactRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const phoneInputId = "register-phone"

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const validate = (): { errors: FieldErrors; firstInvalid?: keyof FieldErrors } => {
    const errors: FieldErrors = {}
    const name = contactPerson.trim()
    const mail = email.trim()
    const phone = phoneLocal.trim()

    if (!name) errors.contact_person = "Contact person is required"
    else if (name.length < 2) errors.contact_person = "Enter the contact person’s full name"

    if (!mail) errors.email = "Work email is required"
    else if (!EMAIL_RE.test(mail)) errors.email = "Enter a valid email address"

    if (!phone) errors.phone = "Mobile number is required"
    else {
      const digits = normalizeLocalMobileDigits(phone)
      if (digits.length < country.min || digits.length > country.max) {
        errors.phone = `Enter a valid ${country.name} mobile number`
      }
    }

    const order: (keyof FieldErrors)[] = ["contact_person", "email", "phone"]
    const firstInvalid = order.find((key) => errors[key])
    return { errors, firstInvalid }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")

    const { errors, firstInvalid } = validate()
    setFieldErrors(errors)
    if (firstInvalid) {
      if (firstInvalid === "contact_person") contactRef.current?.focus()
      else if (firstInvalid === "email") emailRef.current?.focus()
      else document.getElementById(phoneInputId)?.focus()
      return
    }

    setIsLoading(true)

    try {
      const debugB2b =
        process.env.NODE_ENV === "development" ||
        process.env.NEXT_PUBLIC_DEBUG_B2B_REGISTRATION === "1"
      const portalLink = typeof window !== "undefined" ? window.location.origin : ""
      const emailTrimmed = email.trim()
      const derivedCompanyName = (() => {
        const domain = emailTrimmed.includes("@") ? emailTrimmed.split("@")[1] : ""
        const base = domain.split(".")[0]
        return (base || contactPerson.trim() || "Business").slice(0, 140)
      })()

      const e164Phone = toE164(country.dialCode, phoneLocal)

      if (debugB2b) {
        console.groupCollapsed("[B2B] Signup submit")
        console.log("portal_link (browser URL):", portalLink)
        console.log("form(raw):", {
          contact_person: contactPerson,
          email,
          phoneLocal,
          country: country.iso2,
        })
        console.groupEnd()
      }

      const payload: B2bRegistrationPayload = {
        company_name: derivedCompanyName,
        contact_person: contactPerson.trim(),
        email: emailTrimmed,
        phone: e164Phone,
        portal_link: portalLink,
        gst_number: "",
        address_line_1: "",
        address_line_2: "",
        city: "",
        state: "",
        country: "Australia",
        pincode: "",
      }

      if (debugB2b) {
        const safePayload = {
          ...payload,
          email:
            typeof payload.email === "string" && payload.email.includes("@")
              ? payload.email.replace(/(^.).*(@.*$)/, "$1***$2")
              : payload.email,
          phone:
            typeof payload.phone === "string" && payload.phone.length > 4
              ? `${payload.phone.slice(0, 2)}***${payload.phone.slice(-2)}`
              : payload.phone,
        }
        console.log("[B2B] portal_link:", portalLink)
        console.log("[B2B] payload:", safePayload)
        console.log("[B2B] calling apiClient.createB2bRegistration…")
      }

      const res = await apiClient.createB2bRegistration(payload)
      formatApiMessage(res?.message)
      setSubmittedEmail(emailTrimmed)
      setIsSuccess(true)
      if (debugB2b) console.log("[B2B] success:", res)
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(
          typeof err.message === "string" && err.message.length > 0
            ? err.message
            : "Registration failed. Please try again."
        )
        if (
          (process.env.NODE_ENV === "development" ||
            process.env.NEXT_PUBLIC_DEBUG_B2B_REGISTRATION === "1") &&
          typeof window !== "undefined"
        ) {
          console.error("[B2B] ApiError:", err.status, err.message)
        }
      } else {
        setFormError("Something went wrong. Please try again.")
        if (
          (process.env.NODE_ENV === "development" ||
            process.env.NEXT_PUBLIC_DEBUG_B2B_REGISTRATION === "1") &&
          typeof window !== "undefined"
        ) {
          console.error("[B2B] Unknown error:", err)
        }
      }
    } finally {
      setIsLoading(false)
    }
  }

  const card = (
    <LoginBox
      className={cn(
        "max-w-[520px]",
        isStoreAuth &&
          "rounded-[28px] px-5 py-7 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_30px_60px_-20px_rgba(10,69,20,0.22),0_8px_20px_rgba(10,69,20,0.06)] dark:shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55),0_8px_20px_rgba(0,0,0,0.35)] sm:px-7 sm:py-8"
      )}
    >
      {isSuccess ? (
        <div className="px-1 py-1 text-center">
          <div
            className="mx-auto mb-[18px] grid h-[72px] w-[72px] place-items-center rounded-full bg-[#E3EFE5] text-[#075A0E] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
            aria-hidden
          >
            <Check className="h-[34px] w-[34px]" strokeWidth={2.6} />
          </div>
          <h2 className="mb-3 text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
            Registration submitted
          </h2>
          <p className="mx-auto mb-[22px] max-w-[38ch] text-base leading-relaxed text-[#5B6675] dark:text-[#9AA3AF]">
            Your distributor will review your request. We’ll email{" "}
            <strong className="font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
              {submittedEmail}
            </strong>{" "}
            once your portal access is ready.
          </p>
          <Link
            href="/login"
            className={cn(
              "flex h-[52px] w-full items-center justify-center rounded-[14px]",
              "border-[1.5px] border-[#C9DECD] bg-[#E3EFE5] text-[17px] font-semibold text-[#075A0E]",
              "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]",
              "hover:bg-[#d7eadb] dark:hover:brightness-110",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
            )}
          >
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-[18px] flex items-center">
            <Link
              href="/login"
              aria-label="Back to sign in"
              className={cn(
                "grid h-11 w-11 place-items-center rounded-xl",
                "border-[1.5px] border-[#C9DECD] bg-[#E3EFE5] text-[#075A0E]",
                "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
              )}
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2.5} aria-hidden />
            </Link>
          </div>

          <h2 className="mb-1.5 text-center text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
            Register your business
          </h2>
          <p className="mb-3 text-center text-base text-[#5B6675] dark:text-[#9AA3AF]">
            Share your contact details to request portal access.
          </p>
          <p className="-mt-1 mb-6 flex items-center justify-center gap-2.5 text-[15px] text-[#5B6675] dark:text-[#9AA3AF]">
            <ShieldCheck
              className="h-[18px] w-[18px] shrink-0 text-[#075A0E] dark:text-[#7DDA8A]"
              aria-hidden
            />
            Requests are reviewed by your distributor.
          </p>

          <div className="mb-5 text-left">
            <label
              htmlFor="contact_person"
              className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
            >
              Contact person
              <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                *
              </span>
            </label>
            <div className={loginFieldClass({ error: Boolean(fieldErrors.contact_person) })}>
              <UserRound
                className="h-5 w-5 shrink-0 text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]"
                aria-hidden
              />
              <input
                ref={contactRef}
                id="contact_person"
                type="text"
                autoComplete="name"
                placeholder="Jane Doe"
                value={contactPerson}
                disabled={isLoading}
                aria-invalid={Boolean(fieldErrors.contact_person)}
                aria-describedby={
                  fieldErrors.contact_person ? "contact_person-error" : undefined
                }
                className={loginFieldInputClass}
                onChange={(e) => {
                  setContactPerson(e.target.value)
                  clearFieldError("contact_person")
                }}
              />
            </div>
            {fieldErrors.contact_person ? (
              <p id="contact_person-error" className={loginErrorClass} role="alert">
                {fieldErrors.contact_person}
              </p>
            ) : null}
          </div>

          <div className="mb-5 text-left">
            <label
              htmlFor="email"
              className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
            >
              Work email
              <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                *
              </span>
            </label>
            <div className={loginFieldClass({ error: Boolean(fieldErrors.email) })}>
              <Mail
                className="h-5 w-5 shrink-0 text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]"
                aria-hidden
              />
              <input
                ref={emailRef}
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                disabled={isLoading}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? "email-error" : undefined}
                className={loginFieldInputClass}
                onChange={(e) => {
                  setEmail(e.target.value)
                  clearFieldError("email")
                }}
              />
            </div>
            {fieldErrors.email ? (
              <p id="email-error" className={loginErrorClass} role="alert">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="mb-4">
            <PhoneNumberField
              id={phoneInputId}
              value={phoneLocal}
              country={country}
              error={fieldErrors.phone}
              disabled={isLoading}
              required
              onValueChange={setPhoneLocal}
              onCountryChange={setCountry}
              onClearError={() => clearFieldError("phone")}
            />
          </div>

          {formError ? (
            <p className="mt-3 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
              {formError}
            </p>
          ) : null}

          <LoginPrimaryButton loading={isLoading} loadingLabel="Submitting…">
            Submit registration
          </LoginPrimaryButton>

          <p
            className={cn(
              loginHelpClass,
              "mt-[22px] border-t border-[#DDE2E8] pt-[18px] dark:border-[#2C3630]"
            )}
          >
            Already have access?{" "}
            <Link href="/login" className={loginLinkClass}>
              Sign in
            </Link>
          </p>
        </form>
      )}
    </LoginBox>
  )

  if (authLoading || isAuthenticated) return null

  if (isStoreAuth) {
    return (
      <StoreAuthBackdrop>
        <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-8">
          {card}
        </div>
      </StoreAuthBackdrop>
    )
  }

  return (
    <div className="relative flex min-h-[calc(100dvh-4.75rem)] flex-col overflow-x-hidden bg-[#f7f8f3] text-foreground dark:bg-background">
      <LoginTradeBackdrop />
      <main className="relative z-10 flex flex-1 items-center justify-center px-5 pt-12 pb-[140px]">
        {card}
      </main>
    </div>
  )
}
