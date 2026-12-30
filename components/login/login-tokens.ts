import { cn } from "@/lib/utils"

/** Brand tokens from the B2B login sample (light + dark). */
export const LOGIN_BRAND = {
  primary: "#075A0E",
  primaryDark: "#3D9B4A",
  halo: "#E3EFE5",
  ink: "#1A2330",
  inkSoft: "#5B6675",
  inkFaint: "#9AA3AF",
  fieldBg: "#F4F6F8",
  fieldLine: "#DDE2E8",
  surface: "#FFFFFF",
  danger: "#C62828",
  identityBorder: "#C9DECD",
} as const

export const loginBoxShellClass = cn(
  "relative z-10 w-full max-w-[440px] overflow-visible",
  "bg-white text-[#1A2330] dark:bg-[#171D19] dark:text-[#F2F5F2]",
  "rounded-[24px] border border-[#DDE2E8] dark:border-[#2C3630]",
  "px-5 py-5 sm:px-6 sm:py-5",
  "shadow-[0_18px_40px_rgba(10,69,20,0.10)] dark:shadow-[0_18px_40px_rgba(0,0,0,0.45)]",
  "font-[family-name:var(--font-ibm-plex-sans),ui-sans-serif,system-ui,sans-serif]"
)

export const loginFieldClass = (opts?: { error?: boolean; focused?: boolean }) =>
  cn(
    "group flex h-12 items-center gap-3 rounded-[14px] border-[1.5px] px-4 transition-[border-color,box-shadow,background] duration-150",
    "bg-[#F4F6F8] border-[#DDE2E8] dark:bg-[#222A25] dark:border-[#3A4540]",
    "focus-within:bg-white focus-within:border-[#075A0E] focus-within:shadow-[0_0_0_5px_#E3EFE5]",
    // Keep the field dark when focused (do not flash to white).
    "dark:focus-within:bg-[#222A25] dark:focus-within:border-[#3D9B4A] dark:focus-within:shadow-[0_0_0_5px_rgba(61,155,74,0.22)]",
    opts?.focused &&
      !opts?.error &&
      "bg-white border-[#075A0E] shadow-[0_0_0_5px_#E3EFE5] dark:bg-[#222A25] dark:border-[#3D9B4A] dark:shadow-[0_0_0_5px_rgba(61,155,74,0.22)]",
    opts?.error &&
      "border-[#C62828] shadow-[0_0_0_5px_rgba(198,40,40,0.12)] focus-within:border-[#C62828] focus-within:shadow-[0_0_0_5px_rgba(198,40,40,0.12)] dark:border-[#F07178] dark:shadow-[0_0_0_5px_rgba(240,113,120,0.18)]"
  )

export const loginFieldInputClass = cn(
  // `.login-field-input` pairs with globals.css autofill overrides (suggestion pick).
  "login-field-input h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[17px] outline-none",
  "text-[#1A2330] dark:text-[#F2F5F2]",
  "placeholder:italic placeholder:text-[#9AA3AF] dark:placeholder:text-[#7A8580]",
  "disabled:cursor-not-allowed disabled:opacity-60"
)

export const loginPrimaryBtnClass = cn(
  "mt-4 flex h-12 w-full items-center justify-center gap-2.5 rounded-[14px]",
  "bg-[var(--login-accent,#075A0E)] text-lg font-semibold text-white dark:bg-[var(--login-accent,#2E8B3A)]",
  "shadow-[0_10px_22px_rgba(7,90,14,0.22)] dark:shadow-[0_10px_22px_rgba(46,139,58,0.28)]",
  "transition-[filter,transform] duration-150",
  "hover:brightness-[1.08] active:translate-y-px",
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-3 focus-visible:outline-[#E3EFE5]",
  "dark:focus-visible:outline-[rgba(61,155,74,0.35)]",
  "disabled:cursor-progress disabled:opacity-70"
)

export const loginLinkClass = cn(
  "cursor-pointer border-0 bg-transparent p-0 font-semibold text-[#075A0E] dark:text-[#4ADE80]",
  "hover:underline focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#075A0E] dark:focus-visible:outline-[#4ADE80]"
)

export const loginHelpClass =
  "mt-3 text-center text-sm text-[#5B6675] dark:text-[#9AA3AF]"

export const loginErrorClass =
  "mt-2 px-0.5 text-sm text-[#C62828] dark:text-[#F07178]"

export const loginInkClass = "text-[#1A2330] dark:text-[#F2F5F2]"
export const loginMutedClass = "text-[#5B6675] dark:text-[#9AA3AF]"
