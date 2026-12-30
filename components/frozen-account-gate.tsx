"use client"

import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth/context"
import {
  fetchAccountStatus,
  isCustomerManuallyFrozen,
  useAccountStatus,
} from "@/lib/api/account-status"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { Lock } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState, type ReactNode } from "react"

const CONTACT_PATH = "/contact"

export const FrozenAccountGate = ({ children }: { children: ReactNode }) => {
  const { user, isAuthenticated, logout } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const { data: accountStatus, mutate } = useAccountStatus()
  const [signingOut, setSigningOut] = useState(false)
  const [checkingAgain, setCheckingAgain] = useState(false)
  const [checkMessage, setCheckMessage] = useState("")
  const contactSupportRef = useRef<HTMLAnchorElement>(null)
  const checkedPathRef = useRef(pathname)

  // Check again on every page change, so a freeze applied mid-session takes effect.
  useEffect(() => {
    if (checkedPathRef.current === pathname) return
    checkedPathRef.current = pathname
    void mutate()
  }, [pathname, mutate])

  const frozen = isAuthenticated && isCustomerManuallyFrozen(accountStatus)
  const allowContact = pathname === CONTACT_PATH || pathname.startsWith(`${CONTACT_PATH}/`)
  const blocked = frozen && !allowContact
  const signedInAs = user?.email || user?.username || ""

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await logout()
      router.push("/login")
    } finally {
      setSigningOut(false)
    }
  }

  const handleCheckAgain = async () => {
    if (!user?.customerId || checkingAgain) return
    setCheckingAgain(true)
    setCheckMessage("")
    try {
      const next = await fetchAccountStatus(user)
      await mutate(next, { revalidate: false })
      if (isCustomerManuallyFrozen(next)) {
        setCheckMessage("Your account is still restricted.")
      }
    } catch {
      setCheckMessage("Could not check your account. Please try again.")
    } finally {
      setCheckingAgain(false)
    }
  }

  const handleOpenAutoFocus = (event: Event) => {
    event.preventDefault()
    contactSupportRef.current?.focus()
  }

  return (
    <>
      {blocked ? (
        <div className="min-h-screen bg-background" aria-hidden="true" />
      ) : (
        children
      )}

      <DialogPrimitive.Root open={blocked}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="frozen-account-overlay fixed inset-0 z-[90] bg-black/50 dark:bg-black/70" />
          <DialogPrimitive.Content
            role="alertdialog"
            aria-modal="true"
            data-lenis-prevent
            onOpenAutoFocus={handleOpenAutoFocus}
            onEscapeKeyDown={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => event.preventDefault()}
            onInteractOutside={(event) => event.preventDefault()}
            className="fixed inset-0 z-[91] flex overflow-y-auto p-4 outline-none sm:p-6"
          >
            <div className="frozen-account-dialog m-auto flex w-full max-w-[480px] flex-col gap-5 rounded-[24px] bg-card p-6 text-card-foreground shadow-[0_24px_60px_rgba(0,0,0,0.3)] sm:p-8">
              <div className="flex flex-col items-center gap-3 text-center">
                <span className="grid h-16 w-16 place-items-center rounded-full bg-[#fdf0d5] text-[#9a5b00] dark:bg-[#3a2c14] dark:text-[#f0c36a]">
                  <Lock className="h-[30px] w-[30px]" aria-hidden="true" />
                </span>
                <DialogPrimitive.Title className="text-[28px] leading-[1.25] font-bold text-foreground">
                  Ordering is paused on your account
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-base leading-[1.55] text-muted-foreground">
                  Your administrator has restricted this account, so you can&apos;t place orders right now.
                </DialogPrimitive.Description>
              </div>

              <div className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3.5">
                <span className="text-[13px] text-muted-foreground">Signed in as</span>
                <strong className="text-base break-words text-foreground">{signedInAs}</strong>
              </div>

              <div className="flex flex-col gap-1.5">
                <h2 className="text-base font-semibold text-foreground">To start ordering again</h2>
                <ol className="list-decimal pl-5 text-[15px] leading-[1.6] text-foreground/90">
                  <li>Contact support to request a review of your account.</li>
                  <li>
                    Once it is unblocked, select <strong>Check again</strong>.
                  </li>
                </ol>
              </div>

              <div className="flex flex-col gap-2.5">
                <Button asChild className="h-[52px] rounded-xl text-[17px] font-semibold">
                  <Link ref={contactSupportRef} href={CONTACT_PATH}>
                    Contact support
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-[52px] rounded-xl text-base font-semibold"
                  onClick={() => void handleCheckAgain()}
                  disabled={checkingAgain}
                  aria-busy={checkingAgain}
                >
                  {checkingAgain ? "Checking..." : "Check again"}
                </Button>
                {checkMessage ? (
                  <p role="status" className="text-center text-sm text-[#9a5b00] dark:text-[#f0c36a]">
                    {checkMessage}
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="h-11 text-[15px] text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-progress disabled:opacity-70"
                >
                  {signingOut ? "Signing out..." : "Sign out"}
                </button>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )
}
