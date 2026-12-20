import localFont from "next/font/local"

/**
 * Portal-wide UI font for the B2B shell.
 * Self-hosted so the production build does not download fonts from Google Fonts.
 * Google Fonts can return extensionless font URLs that crash next/font/google.
 */
export const ibmPlexSans = localFont({
  src: [
    {
      path: "./files/ibm-plex-sans-variable.woff2",
      weight: "400 700",
      style: "normal",
    },
  ],
  variable: "--font-ibm-plex-sans",
  display: "swap",
  preload: true,
})
