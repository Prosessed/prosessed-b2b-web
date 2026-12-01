"use client"

import type React from "react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Eye, EyeOff, Loader2, Lock } from "lucide-react"
import { requestOTP, verifyOtpAndResetPassword } from "@/lib/api/auth"
import {
  AuthBackLink,
  AuthChips,
  CompanyChip,
  EmailChip,
  ResendOtpControl,
} from "@/components/login/auth-chips"
import { useBrandOptional } from "@/components/brand-provider"
import { LoginBox, LoginPrimaryButton } from "@/components/login/login-box"
import { OtpInput } from "@/components/login/otp-input"
import { StoreAuthBackdrop } from "@/components/login/store-auth-backdrop"
import {
  loginErrorClass,
  loginFieldClass,
  loginFieldInputClass,
  loginHelpClass,
  loginLinkClass,
} from "@/components/login/login-tokens"
import { cn } from "@/lib/utils"

const LOGIN_EMAIL_KEY = "login_email"
const LOGIN_COMPANY_KEY = "login_company"
const RESEND_COOLDOWN_SECONDS = 30
const MIN_PASSWORD_LENGTH = 6

function clearLoginSession() {
  if (typeof window === "undefined") return
  sessionStorage.removeItem(LOGIN_EMAIL_KEY)
  sessionStorage.removeItem(LOGIN_COMPANY_KEY)
}

type Step = "email" | "otp" | "success"

export default function ForgotPasswordPage() {
  const router = useRouter()
  const brand = useBrandOptional()
  const isStoreAuth = Boolean(brand?.features.loginHighlights)
  const [step, setStep] = useState<Step>("email")
  const [email, setEmail] = useState("")
  const [company, setCompany] = useState<{ company_name: string; company_url: string } | null>(null)
  const [otp, setOtp] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isNewPasswordVisible, setIsNewPasswordVisible] = useState(false)
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false)
  const [otpError, setOtpError] = useState("")
  const [newPasswordError, setNewPasswordError] = useState("")
  const [confirmPasswordError, setConfirmPasswordError] = useState("")
  const [formError, setFormError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [ready, setReady] = useState(false)
  const [resendCooldown, setResendCooldown] = useState(0)

  useEffect(() => {
    const storedEmail = sessionStorage.getItem(LOGIN_EMAIL_KEY)
    const storedCompany = sessionStorage.getItem(LOGIN_COMPANY_KEY)
    if (!storedEmail || !storedCompany) {
      router.replace("/login")
      return
    }
    try {
      setEmail(storedEmail)
      setCompany(JSON.parse(storedCompany) as { company_name: string; company_url: string })
    } catch {
      router.replace("/login")
      return
    }
    setReady(true)
  }, [router])

  useEffect(() => {
    if (resendCooldown <= 0) return
    const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendCooldown])

  const companyUrl = company?.company_url ?? null

  const handleChangeEmail = () => {
    clearLoginSession()
    router.push("/login")
  }

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!companyUrl) return
    setFormError("")
    setIsLoading(true)
    try {
      await requestOTP(email, companyUrl)
      setOtp("")
      setNewPassword("")
      setConfirmPassword("")
      setOtpError("")
      setNewPasswordError("")
      setConfirmPasswordError("")
      setStep("otp")
      setResendCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to send OTP. Please try again."
      setFormError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (!companyUrl || resendCooldown > 0) return
    setFormError("")
    setOtpError("")
    setIsResending(true)
    try {
      await requestOTP(email, companyUrl)
      setResendCooldown(RESEND_COOLDOWN_SECONDS)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to resend OTP. Please try again."
      setFormError(message)
    } finally {
      setIsResending(false)
    }
  }

  const handleOtpAndResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")

    const trimmedOtp = otp.replace(/\D/g, "").slice(0, 6)
    let hasError = false

    if (trimmedOtp.length !== 6) {
      setOtpError("Enter the 6-digit code")
      hasError = true
    } else {
      setOtpError("")
    }

    if (!newPassword) {
      setNewPasswordError("New password is required")
      hasError = true
    } else if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setNewPasswordError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
      hasError = true
    } else {
      setNewPasswordError("")
    }

    if (newPassword !== confirmPassword) {
      setConfirmPasswordError("Passwords don't match")
      hasError = true
    } else {
      setConfirmPasswordError("")
    }

    if (hasError || !companyUrl) return

    setIsLoading(true)
    try {
      await verifyOtpAndResetPassword(email, trimmedOtp, newPassword, companyUrl)
      sessionStorage.setItem("password_reset_success", "1")
      setStep("success")
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Incorrect code. Check it and try again."
      setOtpError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSignInAfterSuccess = () => {
    router.push("/login")
  }

  const handleUseDifferent = () => {
    clearLoginSession()
    router.push("/login")
  }

  const handleBackFromVerify = () => {
    clearLoginSession()
    router.push("/login")
  }

  const content = (
    <>
      {!ready ? (
        <div className="flex items-center justify-center py-12">
          <Loader2
            className="h-8 w-8 animate-spin text-[#075A0E] dark:text-[#7DDA8A]"
            aria-hidden
          />
          <span className="sr-only">Loading</span>
        </div>
      ) : (
        <LoginBox
          className={cn(
            isStoreAuth &&
              "rounded-[28px] px-5 py-7 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_30px_60px_-20px_rgba(10,69,20,0.22),0_8px_20px_rgba(10,69,20,0.06)] dark:shadow-[0_30px_60px_-20px_rgba(0,0,0,0.55),0_8px_20px_rgba(0,0,0,0.35)] sm:px-7 sm:py-8"
          )}
        >
          {step === "email" ? (
            <form onSubmit={handleSendOtp} noValidate className="text-left">
              <h2 className="mb-1.5 text-center text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
                Reset your password
              </h2>
              <p className="mb-6 text-center text-base text-[#5B6675] dark:text-[#9AA3AF]">
                We&apos;ll email you a one-time code for this company.
              </p>

              <AuthChips>
                <EmailChip email={email} onChange={handleChangeEmail} />
                {company ? (
                  <CompanyChip name={company.company_name} url={company.company_url} />
                ) : null}
              </AuthChips>

              {formError ? (
                <p className="mb-2 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
                  {formError}
                </p>
              ) : null}

              <LoginPrimaryButton loading={isLoading} loadingLabel="Sending…">
                Send OTP
              </LoginPrimaryButton>

              <p
                className={cn(
                  loginHelpClass,
                  "mt-[22px] border-t border-[#DDE2E8] pt-[18px] text-base dark:border-[#2C3630]"
                )}
              >
                Remember your password?{" "}
                <Link
                  href="/login"
                  onClick={() => clearLoginSession()}
                  className={loginLinkClass}
                >
                  Sign in
                </Link>
              </p>
            </form>
          ) : null}

          {step === "otp" ? (
            <form onSubmit={handleOtpAndResetSubmit} noValidate className="text-left">
              <h2 className="mb-1.5 text-center text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
                Verify &amp; reset
              </h2>
              <p className="mb-6 text-center text-base text-[#5B6675] dark:text-[#9AA3AF]">
                Enter the code sent to{" "}
                <strong className="font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
                  {email}
                </strong>{" "}
                and create a new password.
              </p>

              <div className="mb-5">
                <label className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
                  OTP code
                  <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                    *
                  </span>
                </label>
                <OtpInput
                  value={otp}
                  error={Boolean(otpError)}
                  disabled={isLoading}
                  onChange={(value) => {
                    setOtp(value)
                    if (otpError) setOtpError("")
                    if (formError) setFormError("")
                  }}
                />
                {otpError ? (
                  <p className={loginErrorClass} role="alert">
                    {otpError}
                  </p>
                ) : null}
              </div>

              <div className="mb-5">
                <label
                  htmlFor="new-password"
                  className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
                >
                  New password
                  <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                    *
                  </span>
                </label>
                <div className={loginFieldClass({ error: Boolean(newPasswordError) })}>
                  <span
                    className="grid shrink-0 place-items-center text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]"
                    aria-hidden
                  >
                    <Lock className="h-5 w-5" strokeWidth={2.2} />
                  </span>
                  <input
                    id="new-password"
                    type={isNewPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    value={newPassword}
                    disabled={isLoading}
                    className={loginFieldInputClass}
                    onChange={(e) => {
                      setNewPassword(e.target.value)
                      if (newPasswordError) setNewPasswordError("")
                      if (confirmPasswordError) setConfirmPasswordError("")
                    }}
                  />
                  <button
                    type="button"
                    className="grid rounded-md p-1 text-[#5B6675] hover:text-[#1A2330] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:text-[#9AA3AF] dark:hover:text-[#F2F5F2] dark:focus-visible:outline-[#4ADE80]"
                    aria-label={isNewPasswordVisible ? "Hide password" : "Show password"}
                    aria-pressed={isNewPasswordVisible}
                    tabIndex={0}
                    disabled={isLoading}
                    onClick={() => setIsNewPasswordVisible((prev) => !prev)}
                  >
                    {isNewPasswordVisible ? (
                      <EyeOff className="h-[22px] w-[22px]" strokeWidth={2} />
                    ) : (
                      <Eye className="h-[22px] w-[22px]" strokeWidth={2} />
                    )}
                  </button>
                </div>
                {newPasswordError ? (
                  <p className={loginErrorClass} role="alert">
                    {newPasswordError}
                  </p>
                ) : null}
              </div>

              <div className="mb-5">
                <label
                  htmlFor="confirm-password"
                  className="mb-2.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]"
                >
                  Confirm password
                  <span className="ml-1 text-[#C62828] dark:text-[#F07178]" aria-hidden>
                    *
                  </span>
                </label>
                <div className={loginFieldClass({ error: Boolean(confirmPasswordError) })}>
                  <span
                    className="grid shrink-0 place-items-center text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]"
                    aria-hidden
                  >
                    <Lock className="h-5 w-5" strokeWidth={2.2} />
                  </span>
                  <input
                    id="confirm-password"
                    type={isConfirmPasswordVisible ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    disabled={isLoading}
                    className={loginFieldInputClass}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value)
                      if (confirmPasswordError) setConfirmPasswordError("")
                    }}
                  />
                  <button
                    type="button"
                    className="grid rounded-md p-1 text-[#5B6675] hover:text-[#1A2330] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:text-[#9AA3AF] dark:hover:text-[#F2F5F2] dark:focus-visible:outline-[#4ADE80]"
                    aria-label={isConfirmPasswordVisible ? "Hide password" : "Show password"}
                    aria-pressed={isConfirmPasswordVisible}
                    tabIndex={0}
                    disabled={isLoading}
                    onClick={() => setIsConfirmPasswordVisible((prev) => !prev)}
                  >
                    {isConfirmPasswordVisible ? (
                      <EyeOff className="h-[22px] w-[22px]" strokeWidth={2} />
                    ) : (
                      <Eye className="h-[22px] w-[22px]" strokeWidth={2} />
                    )}
                  </button>
                </div>
                {confirmPasswordError ? (
                  <p className={loginErrorClass} role="alert">
                    {confirmPasswordError}
                  </p>
                ) : null}
              </div>

              <p
                className="mt-1 mb-0 flex items-start gap-3 rounded-[14px] border-[1.5px] border-[#F3DC9B] bg-[#FFF8E6] px-3.5 py-3 text-sm leading-[1.45] text-[#8A5A00] dark:border-[#5C4A1F] dark:bg-[#2A2312] dark:text-[#E6C97A]"
                role="note"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="mt-px shrink-0"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 11v5M12 8h.01" />
                </svg>
                <span>Check your email for the code. It can take a few minutes to arrive.</span>
              </p>

              {formError ? (
                <p className="mt-3 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
                  {formError}
                </p>
              ) : null}

              <LoginPrimaryButton loading={isLoading} loadingLabel="Resetting…">
                Reset password
              </LoginPrimaryButton>

              <ResendOtpControl
                cooldown={resendCooldown}
                isResending={isResending}
                disabled={isLoading}
                onResend={handleResendOtp}
              />

              <button
                type="button"
                onClick={handleUseDifferent}
                disabled={isLoading}
                className={cn(loginLinkClass, "alt-link mt-3 block w-full text-center text-[15px]")}
              >
                Use a different email or company
              </button>

              <AuthBackLink onClick={handleBackFromVerify} disabled={isLoading} />
            </form>
          ) : null}

          {step === "success" ? (
            <div className="text-center">
              <div
                className="mx-auto mb-[18px] grid h-[72px] w-[72px] place-items-center rounded-full bg-[#E3EFE5] text-[#075A0E] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
                aria-hidden
              >
                <svg
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                >
                  <path d="m5 12 5 5 9-10" />
                </svg>
              </div>
              <h2 className="mb-1.5 text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
                Password updated
              </h2>
              <p className="mb-6 text-base text-[#5B6675] dark:text-[#9AA3AF]">
                You can now sign in with your new password.
              </p>
              <LoginPrimaryButton type="button" onClick={handleSignInAfterSuccess}>
                Sign in
              </LoginPrimaryButton>
            </div>
          ) : null}
        </LoginBox>
      )}
    </>
  )

  if (isStoreAuth) {
    return (
      <StoreAuthBackdrop>
        <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-[1240px] items-center justify-center px-4 py-8">
          {content}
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
      <div className="relative z-10 w-full max-w-[440px]">{content}</div>
    </div>
  )
}
