"use client"

import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"

type OtpInputProps = {
  value: string
  length?: number
  disabled?: boolean
  error?: boolean
  onChange: (value: string) => void
  ariaLabel?: string
}

export const OtpInput = ({
  value,
  length = 6,
  disabled,
  error,
  onChange,
  ariaLabel = "6-digit code",
}: OtpInputProps) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([])
  const didFocusRef = useRef(false)
  const digits = Array.from({ length }, (_, i) => value[i] ?? "")

  useEffect(() => {
    if (disabled || didFocusRef.current) return
    didFocusRef.current = true
    inputsRef.current[0]?.focus()
  }, [disabled])

  const emit = (nextDigits: string[]) => {
    onChange(nextDigits.join("").replace(/\D/g, "").slice(0, length))
  }

  const handleFill = (raw: string, start = 0) => {
    const cleaned = raw.replace(/\D/g, "")
    const next = [...digits]
    cleaned
      .slice(0, length - start)
      .split("")
      .forEach((d, k) => {
        next[start + k] = d
      })
    emit(next)
    inputsRef.current[Math.min(start + cleaned.length, length - 1)]?.focus()
  }

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "")
    if (cleaned.length > 1) {
      handleFill(cleaned, index)
      return
    }
    const next = [...digits]
    next[index] = cleaned
    emit(next)
    if (cleaned && index < length - 1) {
      inputsRef.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault()
      const next = [...digits]
      next[index - 1] = ""
      emit(next)
      inputsRef.current[index - 1]?.focus()
      return
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault()
      inputsRef.current[index - 1]?.focus()
      return
    }
    if (e.key === "ArrowRight" && index < length - 1) {
      e.preventDefault()
      inputsRef.current[index + 1]?.focus()
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    handleFill(e.clipboardData.getData("text") || "", 0)
  }

  return (
    <div
      className={cn(
        "flex justify-center gap-2.5 sm:gap-3",
        error && "[&_input]:border-[#C62828] dark:[&_input]:border-[#F07178]"
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputsRef.current[index] = el
          }}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${index + 1}`}
          className={cn(
            "h-12 w-12 shrink-0 rounded-xl border-[1.5px] text-center sm:h-14 sm:w-14",
            "bg-[#F4F6F8] text-xl font-semibold text-[#1A2330] outline-none sm:text-2xl",
            "dark:bg-[#222A25] dark:text-[#F2F5F2]",
            "border-[#DDE2E8] dark:border-[#3A4540]",
            "transition-[border-color,box-shadow,background]",
            "focus:border-[#075A0E] focus:bg-white focus:shadow-[0_0_0_4px_#E3EFE5]",
            "dark:focus:border-[#3D9B4A] dark:focus:bg-[#222A25] dark:focus:shadow-[0_0_0_4px_rgba(61,155,74,0.22)]",
            digit && "border-[#9CC4A3] bg-white dark:border-[#3D9B4A] dark:bg-[#1A2A1E]",
            "disabled:cursor-not-allowed disabled:opacity-60"
          )}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  )
}
