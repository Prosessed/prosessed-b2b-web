export interface CountryDialCode {
  name: string
  iso2: string
  dialCode: string
  flag: string
  /** Fallback badge colour if the flag image fails to load. */
  color: string
  min: number
  max: number
}

/** Login country picker order. */
export const COUNTRY_DIAL_CODES: CountryDialCode[] = [
  { name: "India", iso2: "IN", dialCode: "+91", flag: "🇮🇳", color: "#E07A1F", min: 10, max: 10 },
  { name: "Australia", iso2: "AU", dialCode: "+61", flag: "🇦🇺", color: "#2F5BEA", min: 9, max: 9 },
  { name: "New Zealand", iso2: "NZ", dialCode: "+64", flag: "🇳🇿", color: "#23398F", min: 8, max: 10 },
  {
    name: "United Arab Emirates",
    iso2: "AE",
    dialCode: "+971",
    flag: "🇦🇪",
    color: "#1E8C4A",
    min: 9,
    max: 9,
  },
  { name: "Singapore", iso2: "SG", dialCode: "+65", flag: "🇸🇬", color: "#C8312E", min: 8, max: 8 },
  {
    name: "United Kingdom",
    iso2: "GB",
    dialCode: "+44",
    flag: "🇬🇧",
    color: "#2448C9",
    min: 10,
    max: 10,
  },
  {
    name: "United States",
    iso2: "US",
    dialCode: "+1",
    flag: "🇺🇸",
    color: "#B8242B",
    min: 10,
    max: 10,
  },
  { name: "Canada", iso2: "CA", dialCode: "+1", flag: "🇨🇦", color: "#D62B2B", min: 10, max: 10 },
  { name: "Malaysia", iso2: "MY", dialCode: "+60", flag: "🇲🇾", color: "#2846A8", min: 9, max: 10 },
  { name: "Nepal", iso2: "NP", dialCode: "+977", flag: "🇳🇵", color: "#C21E2E", min: 10, max: 10 },
  {
    name: "Sri Lanka",
    iso2: "LK",
    dialCode: "+94",
    flag: "🇱🇰",
    color: "#8B1E2D",
    min: 9,
    max: 9,
  },
  {
    name: "South Africa",
    iso2: "ZA",
    dialCode: "+27",
    flag: "🇿🇦",
    color: "#1A7F3C",
    min: 9,
    max: 9,
  },
]

/** Default country for the login mobile chip (Australia). */
export const DEFAULT_COUNTRY_ISO2 = "AU"

/** High-quality SVG flag (ISO 3166-1 alpha-2) — crisp at any size / DPR. */
export const getCountryFlagUrl = (iso2: string): string =>
  `https://flagcdn.com/${iso2.toLowerCase()}.svg`

/** High-res PNG fallback (2x/3x retina) if SVG is unavailable. */
export const getCountryFlagPngUrl = (iso2: string, width = 160): string =>
  `https://flagcdn.com/w${width}/${iso2.toLowerCase()}.png`
