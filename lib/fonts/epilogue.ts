import localFont from "next/font/local"

/**
 * Tenant font, self-hosted so the production build does not download it from Google Fonts.
 * Only used by tenants that pick it; no preload so other sites never download it.
 */
export const epilogue = localFont({
  src: [
    {
      path: "./files/epilogue-variable.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-epilogue",
  display: "swap",
  preload: false,
})
