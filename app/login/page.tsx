"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { apiClient, ApiError } from "@/lib/api/client"
import { useAuth } from "@/lib/auth/context"
import type { Company } from "@/lib/auth/types"
import type { CountryDialCode } from "@/lib/constants/countries"
import { toE164, isValidMobileNumber, normalizeLocalMobileDigits } from "@/lib/utils/phone"
import { cn } from "@/lib/utils"
import { TenantLogo } from "@/components/tenant-logo"
import { PortalLoginShell } from "@/components/portal-login-shell"
import { StoreLoginShell } from "@/components/login/store-login-shell"
import { LoginTradeBackdrop } from "@/components/login/login-trade-backdrop"
import { useBrandOptional } from "@/components/brand-provider"
import {
  LoginBox,
  LoginCompanyStep,
  LoginPrimaryButton,
  LoginSupportLink,
} from "@/components/login/login-box"
import { LoginPasswordStep } from "@/components/login/login-password-step"
import { DEFAULT_COUNTRY, detectMode, IdentifierField } from "@/components/login/identifier-field"

const LOGIN_EMAIL_KEY = "login_email"
const LOGIN_MOBILE_KEY = "login_mobile"
const LOGIN_COMPANY_KEY = "login_company"

type PendingFlow = "email" | "mobile"
type LoginStep = "entry" | "company" | "password"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function LoginPage() {
  const router = useRouter()
  const { login, isAuthenticated, isLoading: authLoading } = useAuth()
  const brand = useBrandOptional()
  const showLoginHighlights = Boolean(brand?.features.loginHighlights)
  const isBrandedTenant =
    Boolean(brand) &&
    !brand?.isDefault &&
    (Boolean(brand?.branding.logoUrl) || Boolean(brand?.features.distinctShell))
  const productName = isBrandedTenant
    ? brand!.branding.productName
    : "B2B Ordering Portal for Retailers"
  const isHeroLogin = Boolean(brand?.features.heroLogin)

  const [step, setStep] = useState<LoginStep>("entry")
  const [identifier, setIdentifier] = useState("")
  const [country, setCountry] = useState<CountryDialCode>(DEFAULT_COUNTRY)
  const [companies, setCompanies] = useState<Company[]>([])
  const [pendingFlow, setPendingFlow] = useState<PendingFlow>("email")
  const [pendingEmail, setPendingEmail] = useState("")
  const [pendingMobile, setPendingMobile] = useState("")
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isOtpLoading, setIsOtpLoading] = useState(false)
  const [error, setError] = useState("")
  const [fieldError, setFieldError] = useState("")
  const [infoMessage, setInfoMessage] = useState("")

  useEffect(() => {
    if (authLoading || !isAuthenticated) return
    router.replace("/")
  }, [authLoading, isAuthenticated, router])

  useEffect(() => {
    const storedEmail = sessionStorage.getItem(LOGIN_EMAIL_KEY)
    const storedCompany = sessionStorage.getItem(LOGIN_COMPANY_KEY)
    if (!storedEmail || !storedCompany) return

    const passwordReset = sessionStorage.getItem("password_reset_success") === "1"
    const resumePassword = sessionStorage.getItem("login_resume_password") === "1"
    if (!passwordReset && !resumePassword) return

    sessionStorage.removeItem("password_reset_success")
    sessionStorage.removeItem("login_resume_password")
    try {
      setPendingEmail(storedEmail)
      setIdentifier(storedEmail)
      setSelectedCompany(JSON.parse(storedCompany) as Company)
      setPendingFlow("email")
      setStep("password")
      if (passwordReset) {
        setInfoMessage("Password updated. Sign in with your new password.")
      }
    } catch {
      sessionStorage.removeItem(LOGIN_EMAIL_KEY)
      sessionStorage.removeItem(LOGIN_COMPANY_KEY)
    }
  }, [])

  const validateIdentifier = (): string => {
    const value = identifier.trim()
    const currentMode = detectMode(value)
    if (!value) return "Email or mobile number is required"
    if (currentMode === "email" && !EMAIL_RE.test(value)) return "Enter a valid email address"
    if (currentMode === "mobile") {
      const digits = normalizeLocalMobileDigits(value)
      if (digits.length < country.min || digits.length > country.max) {
        return "Enter a valid mobile number"
      }
      const e164 = toE164(country.dialCode, digits)
      if (!isValidMobileNumber(e164)) return "Enter a valid mobile number"
    }
    if (currentMode === "empty") return "Email or mobile number is required"
    return ""
  }

  const goToPasswordStep = (email: string, company: Company) => {
    sessionStorage.setItem(LOGIN_EMAIL_KEY, email)
    sessionStorage.setItem(LOGIN_COMPANY_KEY, JSON.stringify(company))
    setPendingEmail(email)
    setSelectedCompany(company)
    setError("")
    setFieldError("")
    setStep("password")
  }

  const sendMobileOtpAndNavigate = async (mobile: string, company: Company) => {
    await apiClient.requestMobileOtp(mobile, company.company_url)
    sessionStorage.setItem(LOGIN_MOBILE_KEY, mobile)
    sessionStorage.setItem(LOGIN_COMPANY_KEY, JSON.stringify(company))
    router.push("/login/mobile-otp")
  }

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    const validationError = validateIdentifier()
    setFieldError(validationError)
    if (validationError) return

    const value = identifier.trim()
    const currentMode = detectMode(value)
    setIsLoading(true)

    try {
      if (currentMode === "email") {
        const companiesData = await apiClient.getCompaniesByEmail(value)

        if (companiesData.length === 0) {
          setError("No companies found for this email address")
          return
        }

        if (companiesData.length === 1) {
          goToPasswordStep(value, companiesData[0])
          return
        }

        setPendingFlow("email")
        setPendingEmail(value)
        setCompanies(companiesData)
        setStep("company")
        return
      }

      const e164 = toE164(country.dialCode, value)
      const companiesData = await apiClient.getCompaniesByMobile(e164)

      if (companiesData.length === 0) {
        setError("No account found for this mobile number")
        return
      }

      if (companiesData.length === 1) {
        await sendMobileOtpAndNavigate(e164, companiesData[0])
        return
      }

      setPendingFlow("mobile")
      setPendingMobile(e164)
      setCompanies(companiesData)
      setStep("company")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError(
          currentMode === "mobile"
            ? "Failed to send OTP. Please try again."
            : "Failed to fetch companies. Please try again."
        )
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleCompanySelect = async (company: Company) => {
    if (pendingFlow === "mobile") {
      setError("")
      setIsLoading(true)
      try {
        await sendMobileOtpAndNavigate(pendingMobile, company)
      } catch (err) {
        if (err instanceof ApiError) {
          setError(err.message)
        } else {
          setError("Failed to send OTP. Please try again.")
        }
      } finally {
        setIsLoading(false)
      }
      return
    }

    goToPasswordStep(pendingEmail || identifier.trim(), company)
  }

  const handlePasswordSubmit = async (password: string) => {
    if (!selectedCompany) return

    if (!password) {
      setFieldError("Password is required")
      return
    }

    const email = pendingEmail || identifier.trim()
    setError("")
    setFieldError("")
    setInfoMessage("")
    setIsLoading(true)

    try {
      const user = await apiClient.login(
        email,
        password,
        selectedCompany.company_url,
        selectedCompany.company_name
      )
      login(user)
      sessionStorage.removeItem(LOGIN_EMAIL_KEY)
      sessionStorage.removeItem(LOGIN_COMPANY_KEY)
      router.replace("/")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || "Login failed. Please check your password and try again.")
      } else if (err instanceof Error && err.message) {
        setError(err.message)
      } else {
        setError("Login failed. Please check your password and try again.")
      }
      setIsLoading(false)
    }
  }

  const handleLoginViaOtp = async () => {
    if (!selectedCompany) return
    const email = pendingEmail || identifier.trim()
    setError("")
    setIsOtpLoading(true)
    try {
      sessionStorage.setItem(LOGIN_EMAIL_KEY, email)
      sessionStorage.setItem(LOGIN_COMPANY_KEY, JSON.stringify(selectedCompany))
      await apiClient.requestLoginOtp(email, selectedCompany.company_url)
      router.push("/login/otp")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError("Failed to send OTP. Please try again.")
      }
    } finally {
      setIsOtpLoading(false)
    }
  }

  const handleBackToEntry = () => {
    sessionStorage.removeItem(LOGIN_EMAIL_KEY)
    sessionStorage.removeItem(LOGIN_MOBILE_KEY)
    sessionStorage.removeItem(LOGIN_COMPANY_KEY)
    sessionStorage.removeItem("login_resume_password")
    sessionStorage.removeItem("password_reset_success")
    setStep("entry")
    setCompanies([])
    setPendingMobile("")
    setPendingEmail("")
    setSelectedCompany(null)
    setError("")
    setFieldError("")
    setInfoMessage("")
  }

  const loginCard = (
    <LoginBox
      className={cn(
        isHeroLogin && "shadow-[0_24px_70px_-28px_rgba(0,0,0,0.3)]",
        showLoginHighlights &&
          "rounded-[28px] px-5 py-7 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_30px_60px_-20px_rgba(10,69,20,0.22),0_8px_20px_rgba(10,69,20,0.06)] dark:shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55),0_8px_20px_rgba(0,0,0,0.35)] sm:px-7 sm:py-8",
        !isHeroLogin &&
          !showLoginHighlights &&
          "max-w-[440px] rounded-[24px] border-border bg-card px-6 py-6 text-card-foreground shadow-[0_18px_48px_rgba(30,60,40,0.12)] sm:p-8 dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)]"
      )}
    >
      {step === "entry" ? (
        <form onSubmit={handleContinue} noValidate>
          <h2
            className={cn(
              "text-center font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]",
              showLoginHighlights
                ? "mb-1.5 text-[30px]"
                : !isHeroLogin
                  ? "mb-1.5 text-[28px] font-bold text-foreground"
                  : "mb-1 text-[26px]"
            )}
          >
            Welcome back
          </h2>
          <p
            className={cn(
              "text-center text-[#5B6675] dark:text-[#9AA3AF]",
              showLoginHighlights
                ? "mb-6 text-base"
                : !isHeroLogin
                  ? "mb-4 text-[15px] text-muted-foreground"
                  : "mb-4 text-sm"
            )}
          >
            Use your registered email or mobile.
          </p>

          <IdentifierField
            value={identifier}
            country={country}
            error={fieldError}
            disabled={isLoading}
            onValueChange={setIdentifier}
            onCountryChange={setCountry}
            onClearError={() => setFieldError("")}
          />

          {error ? (
            <p className="mt-3 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
              {error}
            </p>
          ) : null}

          <LoginPrimaryButton loading={isLoading} loadingLabel="Checking…">
            Continue
          </LoginPrimaryButton>

          <LoginSupportLink />
        </form>
      ) : step === "company" ? (
        <LoginCompanyStep
          companies={companies}
          isLoading={isLoading}
          error={error}
          pendingFlow={pendingFlow}
          onSelect={handleCompanySelect}
          onBack={handleBackToEntry}
          showSignupFooter={false}
        />
      ) : selectedCompany ? (
        <LoginPasswordStep
          email={pendingEmail || identifier.trim()}
          company={selectedCompany}
          isLoading={isLoading}
          isOtpLoading={isOtpLoading}
          error={error}
          fieldError={fieldError}
          infoMessage={infoMessage}
          onPasswordSubmit={handlePasswordSubmit}
          onLoginViaOtp={handleLoginViaOtp}
          onChangeIdentity={handleBackToEntry}
          onClearFieldError={() => setFieldError("")}
        />
      ) : null}
    </LoginBox>
  )

  if (isHeroLogin) {
    return (
      <PortalLoginShell productName={productName} tagline={brand?.branding.tagline}>
        {loginCard}
      </PortalLoginShell>
    )
  }

  if (showLoginHighlights) {
    return <StoreLoginShell companyName="Prosessed">{loginCard}</StoreLoginShell>
  }

  return (
    <div className="relative flex min-h-[calc(100dvh-4.75rem)] flex-col overflow-x-hidden bg-[#f7f8f3] text-foreground dark:bg-background">
      <LoginTradeBackdrop />

      <main className="relative z-10 flex flex-1 flex-col items-center gap-7 px-5 pt-12 pb-[140px]">
        <div className="flex w-full max-w-3xl flex-col items-center gap-2 text-center">
          {isBrandedTenant && brand?.branding.logoUrl && (
            <div className="mb-2 flex justify-center">
              <TenantLogo className="h-12 w-12 md:h-14 md:w-14" size={56} priority />
            </div>
          )}
          <h1 className="m-0 text-[32px] leading-[1.15] font-bold text-foreground sm:text-5xl">
            {productName}
          </h1>
          <p className="m-0 text-[19px] text-muted-foreground">
            Place Order · Ledger · Payment
          </p>
        </div>

        {loginCard}
      </main>
    </div>
  )
}
