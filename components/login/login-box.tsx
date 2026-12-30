"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowRight, Loader2 } from "lucide-react"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { cn } from "@/lib/utils"
import type { Company } from "@/lib/auth/types"
import {
  loginBoxShellClass,
  loginHelpClass,
  loginLinkClass,
  loginPrimaryBtnClass,
} from "@/components/login/login-tokens"

type LoginBoxProps = {
  className?: string
  children: ReactNode
}

export const LoginBox = ({ className, children }: LoginBoxProps) => (
  <section
    aria-live="polite"
    className={cn(ibmPlexSans.variable, ibmPlexSans.className, loginBoxShellClass, className)}
  >
    {children}
  </section>
)

type LoginBoxFooterProps = {
  className?: string
}

export const LoginBoxFooter = ({ className }: LoginBoxFooterProps) => (
  <div
    className={cn(
      "mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#DDE2E8] pt-4 dark:border-[#2C3630]",
      className
    )}
  >
    <div className="min-w-0 text-left">
      <p className="text-[15px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
        New to the portal?
      </p>
      <p className="mt-0.5 text-sm leading-tight text-[#667085] dark:text-[#9AA3AF]">
        Request an account
      </p>
    </div>
    <Link
      href="/signup"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#C9DECD]",
        "bg-[#E3EFE5] px-5 py-2.5 text-base font-semibold text-[#075A0E] whitespace-nowrap",
        "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]",
        "transition-[filter] hover:brightness-[0.97]",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
      )}
      aria-label="Sign up"
    >
      Sign up
    </Link>
  </div>
)

type LoginSupportLinkProps = {
  className?: string
}

export const LoginSupportLink = ({ className }: LoginSupportLinkProps) => (
  <p className={cn(loginHelpClass, className)}>
    Trouble signing in?{" "}
    <Link href="/contact" className={loginLinkClass}>
      Contact support
    </Link>
  </p>
)

type LoginPrimaryButtonProps = {
  type?: "button" | "submit"
  disabled?: boolean
  loading?: boolean
  loadingLabel?: string
  children: ReactNode
  onClick?: () => void
}

export const LoginPrimaryButton = ({
  type = "submit",
  disabled,
  loading,
  loadingLabel,
  children,
  onClick,
}: LoginPrimaryButtonProps) => (
  <button
    type={type}
    disabled={disabled || loading}
    onClick={onClick}
    className={loginPrimaryBtnClass}
  >
    {loading ? (
      <>
        <span
          className="h-[18px] w-[18px] animate-spin rounded-full border-[2.5px] border-white/40 border-t-white"
          aria-hidden
        />
        {loadingLabel ?? children}
      </>
    ) : (
      children
    )}
  </button>
)

type CompanyStepProps = {
  companies: Company[]
  isLoading: boolean
  error?: string
  pendingFlow: "email" | "mobile"
  onSelect: (company: Company) => void
  onBack: () => void
  showSignupFooter?: boolean
}

export const LoginCompanyStep = ({
  companies,
  isLoading,
  error,
  pendingFlow,
  onSelect,
  onBack,
  showSignupFooter = true,
}: CompanyStepProps) => (
  <div className="text-left">
    <h2 className="mb-1.5 text-center text-[30px] font-semibold leading-tight text-[#1A2330] dark:text-[#F2F5F2]">
      Select company
    </h2>
    <p className="mb-6 text-center text-base text-[#5B6675] dark:text-[#9AA3AF]">
      Select your business entity
    </p>

    <div data-lenis-prevent className="max-h-[300px] space-y-3 overflow-y-auto pr-1">
      {companies.map((company, idx) => (
        <button
          key={`${company.company_url}-${idx}`}
          type="button"
          disabled={isLoading}
          onClick={() => onSelect(company)}
          className={cn(
            "group flex w-full items-center justify-between rounded-[14px] border p-4 text-left transition-colors",
            "border-[#DDE2E8] bg-[#F4F6F8] dark:border-[#3A4540] dark:bg-[#222A25]",
            "hover:border-[#075A0E]/40 hover:bg-[#E3EFE5]/50 dark:hover:border-[#3D9B4A]/50 dark:hover:bg-[#1A2A1E]",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
            "disabled:cursor-progress disabled:opacity-70"
          )}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E3EFE5] text-sm font-bold text-[#075A0E] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]">
              {company.company_name.charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold text-[#1A2330] group-hover:text-[#075A0E] dark:text-[#F2F5F2] dark:group-hover:text-[#7DDA8A]">
                {company.company_name}
              </p>
              <p className="truncate font-mono text-xs text-[#5B6675] dark:text-[#9AA3AF]">
                {company.company_url.replace(/https?:\/\//, "").replace(/\/$/, "")}
              </p>
            </div>
          </div>
          {isLoading ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#075A0E] dark:text-[#7DDA8A]" aria-hidden />
          ) : (
            <ArrowRight className="h-5 w-5 shrink-0 text-[#5B6675] transition-transform group-hover:translate-x-0.5 group-hover:text-[#075A0E] dark:text-[#9AA3AF] dark:group-hover:text-[#7DDA8A]" />
          )}
        </button>
      ))}
    </div>

    {error ? (
      <p className="mt-3 text-sm text-[#C62828] dark:text-[#F07178]" role="alert">
        {error}
      </p>
    ) : null}

    <button
      type="button"
      disabled={isLoading}
      onClick={onBack}
      className={cn(
        "mt-4 w-full border-0 bg-transparent py-2 text-base text-[#5B6675] dark:text-[#9AA3AF]",
        "hover:text-[#1A2330] dark:hover:text-[#F2F5F2]",
        "focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
        "disabled:opacity-60"
      )}
    >
      {pendingFlow === "mobile" ? "Use a different number" : "Use a different email"}
    </button>

    {showSignupFooter ? <LoginBoxFooter /> : null}
  </div>
)
