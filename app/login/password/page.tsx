"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

/**
 * Legacy password route — password entry now lives inline on /login.
 * Preserve deep links / OTP "back" by resuming the password step there.
 */
export default function PasswordPage() {
  const router = useRouter()

  useEffect(() => {
    const storedEmail = sessionStorage.getItem("login_email")
    const storedCompany = sessionStorage.getItem("login_company")
    if (storedEmail && storedCompany) {
      sessionStorage.setItem("login_resume_password", "1")
    }
    router.replace("/login")
  }, [router])

  return (
    <div className="flex h-[calc(100dvh-4rem)] items-center justify-center bg-background">
      <Loader2 className="h-8 w-8 animate-spin text-[#075A0E] dark:text-[#7DDA8A]" aria-hidden />
      <span className="sr-only">Redirecting to sign in</span>
    </div>
  )
}
