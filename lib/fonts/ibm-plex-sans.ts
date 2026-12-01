import { IBM_Plex_Sans } from "next/font/google"

/** Scoped to the B2B login box — not applied globally. */
export const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
  preload: false,
})
