"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { Building2, Mail, Smartphone } from "lucide-react"
import { cn } from "@/lib/utils"
import { loginLinkClass } from "@/components/login/login-tokens"

type IdentityChipProps = {
  icon: ReactNode
  primary: string
  secondary?: string
  actionLabel?: string
  onAction?: () => void
  className?: string
}

export const IdentityChip = ({
  icon,
  primary,
  secondary,
  actionLabel,
  onAction,
  className,
}: IdentityChipProps) => (
  <div
    className={cn(
      "mb-3 flex items-center gap-3 rounded-[14px] border-[1.5px] px-4 py-3",
      "border-[#C9DECD] bg-[#E3EFE5]",
      "dark:border-[#2F4A35] dark:bg-[#1A2A1E]",
      className
    )}
  >
    <span className="grid shrink-0 text-[#075A0E] dark:text-[#7DDA8A]" aria-hidden>
      {icon}
    </span>
    <span className="min-w-0 flex-1 text-left">
      <span className="block truncate text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
        {primary}
      </span>
      {secondary ? (
        <span className="block truncate text-sm text-[#5B6675] dark:text-[#9AA3AF]">
          {secondary}
        </span>
      ) : null}
    </span>
    {actionLabel && onAction ? (
      <button type="button" onClick={onAction} className={loginLinkClass}>
        {actionLabel}
      </button>
    ) : null}
  </div>
)

export const MobileChip = ({
  mobile,
  onChange,
}: {
  mobile: string
  onChange?: () => void
}) => (
  <IdentityChip
    icon={<Smartphone className="h-5 w-5" strokeWidth={2} />}
    primary={mobile}
    actionLabel={onChange ? "Change" : undefined}
    onAction={onChange}
  />
)

export const EmailChip = ({
  email,
  onChange,
}: {
  email: string
  onChange?: () => void
}) => (
  <IdentityChip
    icon={<Mail className="h-5 w-5" strokeWidth={2} />}
    primary={email}
    actionLabel={onChange ? "Change" : undefined}
    onAction={onChange}
  />
)

export const CompanyChip = ({
  name,
  url,
}: {
  name: string
  url?: string
}) => {
  const host = url
    ?.replace(/^https?:\/\//, "")
    .replace(/\/app\/?.*$/, "")
    .replace(/\/$/, "")

  return (
    <IdentityChip
      icon={<Building2 className="h-5 w-5" strokeWidth={2} />}
      primary={name}
      secondary={host}
      className="mb-0"
    />
  )
}

export const AuthChips = ({ children }: { children: ReactNode }) => (
  <div className="mb-[22px]">{children}</div>
)

export const AuthBackLink = ({
  href = "/login",
  onClick,
  children = "Back to sign in",
  disabled,
}: {
  href?: string
  onClick?: () => void
  children?: ReactNode
  disabled?: boolean
}) => {
  const className = cn(
    "mt-[22px] flex w-full items-center justify-center gap-2 border-t border-[#DDE2E8] pt-[18px] dark:border-[#2C3630]",
    "text-[15px] font-medium text-[#5B6675] no-underline dark:text-[#9AA3AF]",
    "hover:text-[#075A0E] dark:hover:text-[#4ADE80]",
    "focus-visible:rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]",
    "disabled:pointer-events-none disabled:opacity-60"
  )

  const icon = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(className, "border-x-0 border-b-0 bg-transparent")}
      >
        {icon}
        {children}
      </button>
    )
  }

  return (
    <Link href={href} className={className} aria-disabled={disabled}>
      {icon}
      {children}
    </Link>
  )
}

export const ResendOtpControl = ({
  cooldown,
  isResending,
  disabled,
  onResend,
}: {
  cooldown: number
  isResending?: boolean
  disabled?: boolean
  onResend: () => void
}) => (
  <div className="mt-4 flex justify-center text-[15px] text-[#9AA3AF]">
    {cooldown > 0 ? (
      <span>Resend code in {cooldown}s</span>
    ) : (
      <button
        type="button"
        onClick={onResend}
        disabled={disabled || isResending}
        className={cn(
          loginLinkClass,
          "inline-flex items-center gap-1.5 disabled:cursor-progress disabled:opacity-70"
        )}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          aria-hidden
        >
          <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" />
        </svg>
        {isResending ? "Resending…" : "Resend OTP"}
      </button>
    )}
  </div>
)
