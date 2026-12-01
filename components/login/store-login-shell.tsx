"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import {
  Clock,
  FileText,
  Lock,
  RotateCcw,
  ShoppingBag,
  Truck,
  type LucideIcon,
} from "lucide-react"
import { StoreAuthBackdrop } from "@/components/login/store-auth-backdrop"
import { cn } from "@/lib/utils"

type StoreLoginShellProps = {
  children: ReactNode
  companyName?: string
}

type FeatureCard = {
  title: string
  body: string
  icon: LucideIcon
}

const FEATURES: FeatureCard[] = [
  {
    title: "Place orders",
    body: "Shop the catalogue and reorder your regular items in seconds.",
    icon: ShoppingBag,
  },
  {
    title: "Request quotes",
    body: "Ask for a quote on bulk or new items.",
    icon: FileText,
  },
  {
    title: "Orders & invoices",
    body: "Track every order and view your invoices and payment status.",
    icon: Truck,
  },
  {
    title: "Request returns",
    body: "Raise a return request and follow it until it’s done.",
    icon: RotateCcw,
  },
]

const TRUST_ITEMS: { label: string; icon: LucideIcon }[] = [
  { label: "Secure sign-in", icon: Lock },
  { label: "Order anytime, 24/7", icon: Clock },
  { label: "Easy returns", icon: RotateCcw },
]

export const StoreLoginShell = ({
  children,
  companyName = "Prosessed",
}: StoreLoginShellProps) => {
  const year = new Date().getFullYear()

  return (
    <StoreAuthBackdrop>
      <main className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-9 px-4 py-9 sm:px-6 md:gap-12 md:px-6 md:py-14 lg:grid-cols-[1.1fr_460px] lg:gap-16 lg:px-6 lg:py-16">
        <section className="order-2 text-center lg:order-1 lg:text-left">
          <span
            className={cn(
              "inline-flex items-center gap-2 rounded-full border py-1.5 pr-3 pl-2 text-sm font-semibold",
              "border-[#C9DECD] bg-[#E3EFE5] text-[#075A0E]",
              "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
            )}
          >
            <span
              className="h-2 w-2 rounded-full bg-[#075A0E] shadow-[0_0_0_4px_rgba(7,90,14,0.15)] dark:bg-[#4ADE80] dark:shadow-[0_0_0_4px_rgba(74,222,128,0.2)]"
              aria-hidden
            />
            B2B ordering portal for retailers
          </span>

          <h1 className="mt-5 text-balance text-[clamp(2.25rem,4.6vw,3.625rem)] font-bold leading-[1.06] tracking-[-0.025em] text-[#1A2330] dark:text-[#F5F7F5] lg:mt-5">
            Order what you need,{" "}
            <span className="text-[#075A0E] dark:text-[#4ADE80]">anytime.</span>
          </h1>

          <p className="mx-auto mt-4 max-w-[40ch] text-lg leading-relaxed text-[#5B6675] dark:text-[#A3ADA7] lg:mx-0 lg:text-[19px]">
            Shop the catalogue, request quotes, track your orders and raise
            returns, all from one account.
          </p>

          <ul className="mt-8 grid w-full max-w-[600px] grid-cols-1 gap-3.5 text-left sm:mx-auto sm:grid-cols-2 lg:mx-0">
            {FEATURES.map((feature) => {
              const Icon = feature.icon
              return (
                <li
                  key={feature.title}
                  className={cn(
                    "flex items-start gap-3.5 rounded-2xl border p-4",
                    "border-[#DDE2E8] bg-white/75",
                    "dark:border-[#2C3630] dark:bg-[#171D19]/85",
                    "transition-[border-color,transform,box-shadow] duration-150",
                    "hover:-translate-y-0.5 hover:border-[#C9DECD] hover:shadow-[0_10px_22px_rgba(10,69,20,0.07)]",
                    "dark:hover:border-[#3A5540] dark:hover:shadow-[0_10px_22px_rgba(0,0,0,0.35)]"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-[11px]",
                      "bg-[#E3EFE5] text-[#075A0E]",
                      "dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
                    )}
                  >
                    <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <strong className="mb-0.5 block text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
                      {feature.title}
                    </strong>
                    <span className="text-sm leading-snug text-[#5B6675] dark:text-[#9AA3AF]">
                      {feature.body}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-sm text-[#5B6675] dark:text-[#9AA3AF] lg:justify-start">
            {TRUST_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <p key={item.label} className="inline-flex items-center gap-2">
                  <Icon
                    className="h-[18px] w-[18px] text-[#075A0E] dark:text-[#4ADE80]"
                    aria-hidden
                  />
                  <span>{item.label}</span>
                </p>
              )
            })}
          </div>
        </section>

        <div className="order-1 flex w-full justify-center lg:order-2 lg:justify-end">
          {children}
        </div>
      </main>

      <footer className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-2 px-4 pb-8 text-center text-[13px] text-[#9AA3AF] dark:text-[#7A8580] sm:justify-between sm:px-6 sm:text-left">
        <span>
          © {year} {companyName}
        </span>
        <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1" aria-label="Legal">
          <Link
            href="/terms"
            className="text-[#5B6675] transition-colors hover:text-[#075A0E] focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:text-[#9AA3AF] dark:hover:text-[#4ADE80] dark:focus-visible:outline-[#4ADE80]"
          >
            Terms
          </Link>
          <Link
            href="/privacy"
            className="text-[#5B6675] transition-colors hover:text-[#075A0E] focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:text-[#9AA3AF] dark:hover:text-[#4ADE80] dark:focus-visible:outline-[#4ADE80]"
          >
            Privacy
          </Link>
          <Link
            href="/contact"
            className="text-[#5B6675] transition-colors hover:text-[#075A0E] focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:text-[#9AA3AF] dark:hover:text-[#4ADE80] dark:focus-visible:outline-[#4ADE80]"
          >
            Contact support
          </Link>
        </nav>
      </footer>
    </StoreAuthBackdrop>
  )
}
