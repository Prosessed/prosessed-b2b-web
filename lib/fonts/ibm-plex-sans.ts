import { IBM_Plex_Sans } from "next/font/google"

/** Portal-wide UI font for the B2B shell. */
export const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
  preload: true,
})
