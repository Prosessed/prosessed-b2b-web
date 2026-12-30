import { Suspense } from "react"
import type { ReactNode } from "react"
import type { Metadata } from "next"
import { Analytics } from "@vercel/analytics/next"
import { Toaster } from "sonner"
import { Navigation } from "@/components/navigation"
import { Footer } from "@/components/footer"
import { AuthProvider } from "@/lib/auth/context"
import { CartProvider } from "@/lib/cart/context"
import { SavedListsProvider } from "@/lib/wishlist/context"
import { CartDrawerProvider } from "@/lib/cart/drawer-context"
import { CartDrawer } from "@/components/cart-drawer"
import { AuthGuard } from "@/components/auth-guard"
import { FrozenAccountGate } from "@/components/frozen-account-gate"
import { ThemeScript } from "@/components/theme-script"
import { BrandProvider } from "@/components/brand-provider"
import { SmoothScroll } from "@/components/smooth-scroll"
import { getTenantFromRequest } from "@/lib/brand/resolve"
import { buildTenantThemeCss } from "@/lib/brand/theme-css"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { epilogue } from "@/lib/fonts/epilogue"
import "./globals.css"

// Exactly the metadata the app had before white-labeling.
const ORIGINAL_METADATA: Metadata = {
  title: "B2B Commerce",
  description: "B2B commerce platform for quick ordering",
  generator: "v0.app",
  icons: {
    icon: "/favicon.png",
    apple: "/apple-icon.png",
  },
}

export async function generateMetadata(): Promise<Metadata> {
  try {
    const tenant = await getTenantFromRequest()
    // Default shell tenants (incl. store loginHighlights) keep original metadata.
    if (tenant.isDefault || tenant.features?.loginHighlights) return ORIGINAL_METADATA

    const { branding } = tenant

    return {
      title: {
        default: branding.productName,
        template: `%s | ${branding.productName}`,
      },
      description:
        branding.description ?? "B2B commerce platform for quick ordering",
      generator: "v0.app",
      icons: {
        icon: branding.faviconUrl,
        apple: branding.appleIconUrl ?? branding.faviconUrl,
      },
    }
  } catch {
    return ORIGINAL_METADATA
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode
}>) {
  const tenant = await getTenantFromRequest()
  // Store mirrors the default shell (no white-label chrome); only loginHighlights differ.
  const isDefaultTenant =
    Boolean(tenant.isDefault) || Boolean(tenant.features?.loginHighlights)
  // The default tenant keeps the app's own theme untouched: nothing is injected.
  const themeCss = isDefaultTenant ? "" : buildTenantThemeCss(tenant.branding)

  return (
    <html
      lang="en"
      className={[ibmPlexSans.variable, !isDefaultTenant ? epilogue.variable : ""]
        .filter(Boolean)
        .join(" ")}
      suppressHydrationWarning
    >
      <head>
        {themeCss && (
          <style
            id="tenant-theme"
            dangerouslySetInnerHTML={{ __html: themeCss }}
          />
        )}
        <ThemeScript />
      </head>
      <body
        className={[
          ibmPlexSans.className,
          "font-sans antialiased",
          !isDefaultTenant ? "bg-background text-foreground" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <SmoothScroll />
        <BrandProvider tenant={tenant}>
          <AuthProvider>
            <CartProvider>
              <CartDrawerProvider>
                <AuthGuard>
                  <FrozenAccountGate>
                    <SavedListsProvider>
                      <Suspense fallback={null}>
                        <Navigation />
                      </Suspense>
                      {children}
                      <Footer />
                      <CartDrawer />
                    </SavedListsProvider>
                  </FrozenAccountGate>
                  <Toaster richColors position="top-center" />
                  <Analytics />
                </AuthGuard>
              </CartDrawerProvider>
            </CartProvider>
          </AuthProvider>
        </BrandProvider>
      </body>
    </html>
  )
}
