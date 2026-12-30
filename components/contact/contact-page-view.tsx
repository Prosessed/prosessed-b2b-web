"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, Check, Copy, Mail, Smartphone } from "lucide-react"
import { StoreAuthBackdrop } from "@/components/login/store-auth-backdrop"
import { LoginTradeBackdrop } from "@/components/login/login-trade-backdrop"
import { useCompanyPages } from "@/lib/api/hooks"
import { useAuth } from "@/lib/auth/context"
import {
  resolveContactCards,
  type ContactCard,
} from "@/lib/company-pages"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.left = "-9999px"
    document.body.appendChild(area)
    area.select()
    try {
      return document.execCommand("copy")
    } catch {
      return false
    } finally {
      area.remove()
    }
  }
}

/**
 * Drive mailto/tel from the click handler.
 * If no desktop mail app is installed, mailto fails silently — fall back to Gmail compose.
 */
const openProtocolLink = (href: string) => {
  if (href.startsWith("mailto:")) {
    const email = href.replace(/^mailto:/i, "").split("?")[0]
    window.location.href = href
    window.setTimeout(() => {
      if (!document.hasFocus()) return
      window.open(
        `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`,
        "_blank",
        "noopener,noreferrer"
      )
    }, 700)
    return
  }

  window.location.href = href
}

const openWhatsApp = (href: string) => {
  window.open(href, "_blank", "noopener,noreferrer")
}

type ContactPageViewProps = {
  /** Store host: green glow/grid chrome + login-style page footer. */
  storeChrome?: boolean
  companyName?: string
}

export const ContactPageView = ({
  storeChrome = false,
  companyName = "Prosessed",
}: ContactPageViewProps) => {
  const year = new Date().getFullYear()
  const { isAuthenticated, isLoading: authLoading } = useAuth()
  const { companyPages, isLoading: settingsLoading } = useCompanyPages()
  const contactLoading = authLoading || (isAuthenticated && settingsLoading)
  const contactCards = resolveContactCards(isAuthenticated, companyPages)
  const contactGridClass =
    contactCards.length > 2
      ? "mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:gap-4 md:grid-cols-2 lg:grid-cols-3"
      : contactCards.length > 1
        ? "mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:gap-4 md:grid-cols-2"
        : "mt-6 grid max-w-md grid-cols-1 gap-3 sm:mt-8"
  const [toast, setToast] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const handleCopy = async (card: ContactCard) => {
    const ok = await copyText(card.copyValue)
    if (!ok) return

    setCopiedId(card.id)
    setToast(`Copied ${card.copyValue}`)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      setCopiedId(null)
    }, 2000)
  }

  const content = (
    <>
      <main
        className={cn(
          "mx-auto w-full max-w-[1040px] overflow-x-clip px-4 pt-7 sm:px-6 sm:pt-14 md:px-6",
          storeChrome ? "pb-7 sm:pb-14" : "pb-10 sm:pb-14"
        )}
      >
        <div className="max-w-[640px]">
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
            Support
          </span>
          <h1 className="mt-4 text-balance text-[clamp(2rem,4vw,2.75rem)] font-bold tracking-[-0.02em] text-[#1A2330] dark:text-[#F5F7F5]">
            Contact us
          </h1>
          <p className="mt-2.5 text-lg leading-relaxed text-[#5B6675] dark:text-[#A3ADA7]">
            Questions about an order, an invoice or your account? Email or call
            us and we&apos;ll help you out.
          </p>
        </div>

        {contactLoading ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2" aria-busy="true" aria-live="polite">
            <Skeleton className="h-40 w-full" aria-label="Loading contact details" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : null}

        {!contactLoading && contactCards.length === 0 ? (
          <p className="mt-6 text-sm text-[#5B6675] dark:text-[#A3ADA7]">
            Contact details are not available yet.
          </p>
        ) : null}

        {!contactLoading && contactCards.length > 0 ? (
          <section
            className={contactGridClass}
            aria-label="Contact options"
          >
          {contactCards.map((card) => {
            const Icon = card.icon === "mail" ? Mail : Smartphone
            const isCopied = copiedId === card.id

            return (
              <article
                key={card.id}
                className={cn(
                  "relative flex flex-col gap-3 rounded-[18px] border p-[18px] sm:gap-3.5",
                  "border-[#DDE2E8] bg-white",
                  "dark:border-[#2C3630] dark:bg-[#171D19]/85",
                  "transition-[border-color,box-shadow,transform] duration-150",
                  "hover:-translate-y-0.5 hover:border-[#C9DECD] hover:shadow-[0_14px_30px_rgba(10,69,20,0.08)]",
                  "dark:hover:border-[#3A5540] dark:hover:shadow-[0_14px_30px_rgba(0,0,0,0.35)]"
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "grid h-11 w-11 shrink-0 place-items-center rounded-xl",
                      "bg-[#E3EFE5] text-[#075A0E]",
                      "dark:bg-[#1A2A1E] dark:text-[#7DDA8A]"
                    )}
                    aria-hidden
                  >
                    <Icon className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="m-0 text-base font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
                      {card.title}
                    </h2>
                    <p className="m-0 break-words text-[15px] text-[#5B6675] dark:text-[#A3ADA7]">
                      {card.value}
                    </p>
                  </div>
                </div>

                <p className="m-0 text-[13px] leading-snug text-[#9AA3AF] dark:text-[#7A8580]">
                  {card.hint}
                </p>

                <div className="mt-auto flex flex-wrap gap-2.5">
                  <a
                    href={card.href}
                    className={cn(
                      "relative z-10 inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] text-[15px] font-semibold text-white no-underline",
                      "bg-[#075A0E] hover:bg-[#064A0C]",
                      "dark:bg-[#2E8B3A] dark:hover:bg-[#3A9B46]",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
                    )}
                    onClick={(event) => {
                      event.preventDefault()
                      openProtocolLink(card.href)
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return
                      event.preventDefault()
                      openProtocolLink(card.href)
                    }}
                  >
                    {card.actionLabel}
                  </a>
                  {card.whatsappHref ? (
                    <a
                      href={card.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "relative z-10 inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] text-[15px] font-semibold no-underline",
                        "border-[1.5px] border-[#C9DECD] bg-[#E3EFE5] text-[#075A0E]",
                        "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]",
                        "hover:bg-[#D5E8D9] dark:hover:bg-[#243528]",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
                      )}
                      onClick={(event) => {
                        event.preventDefault()
                        if (!card.whatsappHref) return
                        openWhatsApp(card.whatsappHref)
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return
                        event.preventDefault()
                        if (!card.whatsappHref) return
                        openWhatsApp(card.whatsappHref)
                      }}
                    >
                      WhatsApp
                    </a>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Copy ${card.copyValue}`}
                    title="Copy"
                    className={cn(
                      "relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-[10px]",
                      "border-[1.5px] border-[#C9DECD] bg-[#E3EFE5] text-[#075A0E]",
                      "dark:border-[#2F4A35] dark:bg-[#1A2A1E] dark:text-[#7DDA8A]",
                      "hover:bg-[#D5E8D9] dark:hover:bg-[#243528]",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
                    )}
                    onClick={() => void handleCopy(card)}
                  >
                    {isCopied ? (
                      <Check className="h-4 w-4" strokeWidth={2} aria-hidden />
                    ) : (
                      <Copy className="h-4 w-4" strokeWidth={2} aria-hidden />
                    )}
                  </button>
                </div>
              </article>
            )
          })}
          </section>
        ) : null}

        <div
          className={cn(
            "mt-3 flex flex-wrap items-center justify-between gap-4 rounded-[18px] border px-[22px] py-[18px] sm:mt-4",
            "border-[#C9DECD] bg-[#E3EFE5]",
            "dark:border-[#2F4A35] dark:bg-[#1A2A1E]"
          )}
        >
          <div className="min-w-0">
            <strong className="block text-[17px] font-semibold text-[#1A2330] dark:text-[#F2F5F2]">
              Need to return something?
            </strong>
            <span className="text-[15px] text-[#5B6675] dark:text-[#A3ADA7]">
              You can raise a return request from your orders.
            </span>
          </div>
          <Link
            href="/return-requests"
            className={cn(
              "inline-flex items-center gap-1.5 whitespace-nowrap text-[15px] font-semibold no-underline",
              "text-[#075A0E] hover:underline",
              "dark:text-[#4ADE80] dark:hover:underline",
              "focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
            )}
          >
            Go to Returns
            <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden />
          </Link>
        </div>
      </main>

      <footer className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-center gap-2 px-4 pb-8 text-center text-[13px] text-[#9AA3AF] dark:text-[#7A8580] sm:justify-between sm:px-6 sm:text-left">
        <span>
          © {year} {companyName}
        </span>
        <nav
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1"
          aria-label="Legal"
        >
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
            aria-current="page"
          >
            Contact support
          </Link>
        </nav>
      </footer>

      <div
        role="status"
        aria-live="polite"
        className={cn(
          "fixed bottom-7 left-1/2 z-50 -translate-x-1/2 rounded-xl px-[18px] py-3 text-[15px] shadow-lg",
          "bg-[#1A2330] text-white dark:bg-[#F2F5F2] dark:text-[#0E1310]",
          toast ? "block" : "hidden"
        )}
      >
        {toast}
      </div>
    </>
  )

  if (storeChrome) {
    return <StoreAuthBackdrop>{content}</StoreAuthBackdrop>
  }

  return (
    <div className="relative flex min-h-[calc(100dvh-4.75rem)] flex-col overflow-x-hidden bg-[#f7f8f3] text-foreground dark:bg-background">
      <LoginTradeBackdrop />
      <div className="relative z-10 flex flex-1 flex-col">{content}</div>
    </div>
  )
}
