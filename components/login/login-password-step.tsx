"use client"

import type React from "react"
import { useState } from "react"
import Link from "next/link"
import { Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react"
import { cn } from "@/lib/utils"
import type { Company } from "@/lib/auth/types"
import { LoginPrimaryButton, LoginSupportLink } from "@/components/login/login-box"
import {
  loginErrorClass,
  loginFieldClass,
  loginFieldInputClass,
  loginLinkClass,
} from "@/components/login/login-tokens"

type LoginPasswordStepProps = {
  email: string
  company: Company
  isLoading: boolean
  isOtpLoading: boolean
  error?: string
  fieldError?: string
  infoMessage?: string
  onPasswordSubmit: (password: string) => void
  onLoginViaOtp: () => void
  onChangeIdentity: () => void
  onClearFieldError: () => void
}

export const LoginPasswordStep = ({
  email,
  company,
  isLoading,
  isOtpLoading,
  error,
  fieldError,
  infoMessage,
  onPasswordSubmit,
  onLoginViaOtp,
  onChangeIdentity,
  onClearFieldError,
}: LoginPasswordStepProps) => {
  const [password, setPassword] = useState("")
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onPasswordSubmit(password)
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="text-left">
      <h2 className="mb-5 text-left text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
        Enter your password
      </h2>

      <div className="mb-[22px] flex items-center gap-3 rounded-[14px] border-[1.5px] border-[#C9DECD] bg-[#E3EFE5] px-4 py-3.5 dark:border-[#2F4A35] dark:bg-[#1A2A1E]">
        <span className="grid text-[#075A0E] dark:text-[#7DDA8A]" aria-hidden>
          <Mail className="h-[22px] w-[22px]" strokeWidth={2} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[17px] font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
          {email}
        </span>
        <button
          type="button"
          onClick={onChangeIdentity}
          className={loginLinkClass}
          disabled={isLoading || isOtpLoading}
        >
          Change
        </button>
      </div>

      {company.company_name ? (
        <p className="mb-4 text-sm text-[#5B6675] dark:text-[#9AA3AF]">{company.company_name}</p>
      ) : null}

      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <label htmlFor="password" className="text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
          Password
        </label>
        <Link href="/login/forgot-password" className={cn(loginLinkClass, "text-base")}>
          Forgot password?
        </Link>
      </div>

      <div className={loginFieldClass({ error: Boolean(fieldError) })}>
        <span
          className="grid shrink-0 place-items-center text-[#5B6675] group-focus-within:text-[#075A0E] dark:text-[#9AA3AF] dark:group-focus-within:text-[#7DDA8A]"
          aria-hidden
        >
          <Lock className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <input
          id="password"
          type={isPasswordVisible ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          disabled={isLoading}
          aria-invalid={Boolean(fieldError)}
          aria-describedby={fieldError ? "password-error" : undefined}
          className={loginFieldInputClass}
          autoFocus
          onChange={(e) => {
            setPassword(e.target.value)
            if (fieldError) onClearFieldError()
          }}
        />
        <button
          type="button"
          className={cn(
            "grid rounded-md p-1 text-[#5B6675] dark:text-[#9AA3AF]",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
            "disabled:opacity-50"
          )}
          aria-label={isPasswordVisible ? "Hide password" : "Show password"}
          aria-pressed={isPasswordVisible}
          onClick={() => setIsPasswordVisible((prev) => !prev)}
          disabled={isLoading}
        >
          {isPasswordVisible ? (
            <EyeOff className="h-[22px] w-[22px]" strokeWidth={2} />
          ) : (
            <Eye className="h-[22px] w-[22px]" strokeWidth={2} />
          )}
        </button>
      </div>

      {fieldError ? (
        <p id="password-error" className={loginErrorClass} role="alert">
          {fieldError}
        </p>
      ) : null}

      {infoMessage ? (
        <p className="mt-3 rounded-[14px] border border-[#C9DECD] bg-[#E3EFE5] px-3 py-2.5 text-sm text-[#075A0E] dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]">
          {infoMessage}
        </p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
          {error}
        </p>
      ) : null}

      <LoginPrimaryButton loading={isLoading} loadingLabel="Signing in…" disabled={isOtpLoading}>
        Sign in
      </LoginPrimaryButton>

      <LoginSupportLink />

      <button
        type="button"
        onClick={onLoginViaOtp}
        disabled={isLoading || isOtpLoading}
        className={cn(
          "mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[14px]",
          "border-[1.5px] border-[#DDE2E8] bg-white text-base font-semibold text-[#1A2330]",
          "dark:border-[#3A4540] dark:bg-[#222A25] dark:text-[#F2F5F2]",
          "hover:bg-[#F4F6F8] dark:hover:bg-[#1A211C]",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
          "disabled:cursor-progress disabled:opacity-70"
        )}
      >
        {isOtpLoading ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
            Sending OTP…
          </>
        ) : (
          "Login via OTP"
        )}
      </button>
    </form>
  )
}
