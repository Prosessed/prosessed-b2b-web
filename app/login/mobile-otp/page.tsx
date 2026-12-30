"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { apiClient, ApiError } from "@/lib/api/client"
import { useAuth } from "@/lib/auth/context"
import type { Company } from "@/lib/auth/types"
import { useBrandOptional } from "@/components/brand-provider"
import {
  AuthBackLink,
  AuthChips,
  CompanyChip,
  MobileChip,
  ResendOtpControl,
} from "@/components/login/auth-chips"
import { LoginBox, LoginPrimaryButton } from "@/components/login/login-box"
import { OtpInput } from "@/components/login/otp-input"
import { StoreAuthBackdrop } from "@/components/login/store-auth-backdrop"
import { loginErrorClass } from "@/components/login/login-tokens"
import { cn } from "@/lib/utils"

const LOGIN_MOBILE_KEY = "login_mobile"
const LOGIN_COMPANY_KEY = "login_company"
const RESEND_COOLDOWN_SECONDS = 30

export default function LoginMobileOtpPage() {
  const router = useRouter()
  const { login, isAuthenticated, isLoading: authLoading } = useAuth()
  const brand = useBrandOptional()
  const isStoreAuth = Boolean(brand?.features.loginHighlights)
  const [mobile, setMobile] = useState("")
  const [company, setCompany] = useState<Company | null>(null)
  const [otp, setOtp] = useState("")
  const [otpError, setOtpError] = useState("")
  const [formError, setFormError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [ready, setReady] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(RESEND_COOLDOWN_SECONDS)

  useEffect(() => {
    if (authLoading || !isAuthenticated) return
    router.replace("/")
  }, [authLoading, isAuthenticated, router])

  useEffect(() => {
    if (authLoading || isAuthenticated) return
    const storedMobile = sessionStorage.getItem(LOGIN_MOBILE_KEY)
    const storedCompany = sessionStorage.getItem(LOGIN_COMPANY_KEY)
    if (!storedMobile || !storedCompany) {
      router.replace("/login")
      return
    }
    try {
      setMobile(storedMobile)
      setCompany(JSON.parse(storedCompany) as Company)
    } catch {
      router.replace("/login")
      return
    }
    setReady(true)
  }, [authLoading, isAuthenticated, router])

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  const clearSessionAndGoLogin = () => {
    sessionStorage.removeItem(LOGIN_MOBILE_KEY)
    sessionStorage.removeItem(LOGIN_COMPANY_KEY)
    router.push("/login")
  }

  const handleOtpChange = (value: string) => {
    setOtp(value)
    if (otpError) setOtpError("")
    if (formError) setFormError("")
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!company) return
    const trimmedOtp = otp.replace(/\D/g, "").slice(0, 4)
    if (trimmedOtp.length !== 4) {
      setOtpError("Enter the 4-digit code")
      return
    }
    setOtpError("")
    setFormError("")
    setIsLoading(true)
    try {
      const user = await apiClient.loginWithMobileOtp(
        mobile,
        trimmedOtp,
        company.company_url,
        company.company_name
      )
      login(user)
      sessionStorage.removeItem(LOGIN_MOBILE_KEY)
      sessionStorage.removeItem(LOGIN_COMPANY_KEY)
      router.replace("/")
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setOtpError(err.message)
      } else {
        setOtpError("Incorrect code. Check it and try again.")
      }
      setIsLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (!company || resendCooldown > 0) return
    setOtpError("")
    setFormError("")
    setIsResending(true)
    try {
      await apiClient.requestMobileOtp(mobile, company.company_url)
      setResendCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setFormError(err.message)
      } else {
        setFormError("Failed to resend OTP. Please try again.")
      }
    } finally {
      setIsResending(false)
    }
  }

  if (!ready || !company) {
    const loading = (
      <div className="flex h-[calc(100dvh-4rem)] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#075A0E] dark:text-[#7DDA8A]" aria-hidden />
        <span className="sr-only">Loading</span>
      </div>
    )
    return isStoreAuth ? <StoreAuthBackdrop>{loading}</StoreAuthBackdrop> : (
      <div className="bg-background">{loading}</div>
    )
  }

  const card = (
      <LoginBox
        className={cn(
          isStoreAuth &&
            "rounded-[28px] px-5 py-7 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_30px_60px_-20px_rgba(10,69,20,0.22),0_8px_20px_rgba(10,69,20,0.06)] dark:shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55),0_8px_20px_rgba(0,0,0,0.35)] sm:px-7 sm:py-8"
        )}
      >
        <form onSubmit={handleVerifyOtp} noValidate className="text-left">
          <h2 className="mb-1.5 text-center text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
            Verify OTP
          </h2>
          <p className="mb-6 text-center text-base text-[#5B6675] dark:text-[#9AA3AF]">
            Enter the 4-digit code sent to your mobile.
          </p>

          <AuthChips>
            <MobileChip mobile={mobile} onChange={clearSessionAndGoLogin} />
            <CompanyChip name={company.company_name} url={company.company_url} />
          </AuthChips>

          <div className="mb-5">
            <label className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
              OTP code
              <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                *
              </span>
            </label>
            <OtpInput
              value={otp}
              length={4}
              error={Boolean(otpError)}
              disabled={isLoading}
              onChange={handleOtpChange}
              ariaLabel="4-digit code"
            />
            {otpError ? (
              <p className={loginErrorClass} role="alert">
                {otpError}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p className="mb-2 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
              {formError}
            </p>
          ) : null}

          <LoginPrimaryButton
            loading={isLoading}
            loadingLabel="Verifying…"
            disabled={otp.replace(/\D/g, "").length !== 4}
          >
            Verify & sign in
          </LoginPrimaryButton>

          <ResendOtpControl
            cooldown={resendCooldown}
            isResending={isResending}
            disabled={isLoading}
            onResend={handleResendOtp}
          />

          <AuthBackLink onClick={clearSessionAndGoLogin} disabled={isLoading} />
        </form>
      </LoginBox>
  )

  if (isStoreAuth) {
    return (
      <StoreAuthBackdrop>
        <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-[1240px] items-center justify-center px-4 py-8">
          {card}
        </div>
      </StoreAuthBackdrop>
    )
  }

  return (
    <div className="relative flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden bg-background px-4 py-8">
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] h-[40%] w-[40%] rounded-full bg-primary/5 blur-[120px]" />
        <div className="absolute right-[-10%] bottom-[-10%] h-[40%] w-[40%] rounded-full bg-primary/10 blur-[120px]" />
      </div>
      <div className="relative z-10 w-full max-w-[440px]">{card}</div>
    </div>
  )
}
