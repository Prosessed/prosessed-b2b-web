"use client"

import type { ReactNode } from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import Link from "next/link"
import { cn } from "@/lib/utils"

const STEPS = [
  {
    title: "Request an account",
    body: "New retailers sign up to get access.",
  },
  {
    title: "Sign in",
    body: "Use your registered email or mobile number.",
  },
  {
    title: "Place an order",
    body: "Add products to your cart and place your order.",
  },
  {
    title: "Ledger and payment",
    body: "Check your ledger and make payments.",
  },
] as const

type HowItWorksDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
}

export const HowItWorksDialog = ({ open, onOpenChange, trigger }: HowItWorksDialogProps) => (
  <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-[rgba(12,28,18,0.5)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        data-lenis-prevent
        className={cn(
          "fixed top-1/2 left-1/2 z-[81] flex w-[calc(100%-32px)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col gap-[22px]",
          "rounded-[20px] bg-card p-8 text-card-foreground shadow-[0_24px_60px_rgba(0,0,0,0.25)] outline-none",
          "max-h-[min(100dvh-32px,720px)] overflow-y-auto",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <DialogPrimitive.Title className="text-[28px] leading-tight font-bold text-foreground">
              How the portal works
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-[15px] text-muted-foreground">
              An online ordering portal for retailers.
            </DialogPrimitive.Description>
          </div>
          <DialogPrimitive.Close
            type="button"
            aria-label="Close"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] border border-border bg-card text-[22px] leading-none text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span aria-hidden>×</span>
          </DialogPrimitive.Close>
        </div>

        <ol className="m-0 flex list-none flex-col gap-[18px] p-0">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-bold text-primary">
                {index + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="font-semibold text-foreground">{step.title}</strong>
                <span className="text-[15px] text-muted-foreground">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>

        <DialogPrimitive.Close asChild>
          <Link
            href="/signup"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 text-base font-semibold text-white hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Request an account
          </Link>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
)
