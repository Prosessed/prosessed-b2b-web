import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { GuestLoginHeader } from "@/components/login/guest-login-header"
import { tenants } from "@/lib/brand/tenants"
import { buildTenantThemeCss } from "@/lib/brand/theme-css"

const brand = vi.hoisted(() => ({ value: null as unknown }))
vi.mock("@/components/brand-provider", () => ({ useBrandOptional: () => brand.value, useBrand: () => brand.value }))
vi.mock("next/navigation", () => ({ usePathname: () => "/login" }))

const tenant = (id: string) => tenants.find((entry) => entry.id === id)!
const headerFor = (id: string) => {
  brand.value = { branding: tenant(id).branding, features: tenant(id).features ?? {} }
  return renderToStaticMarkup(createElement(GuestLoginHeader))
}

describe("tenant pages (BUG-28)", () => {
  it("names a white-label tenant in the guest header", () => {
    const html = headerFor("devb2b")
    expect(html).toContain("Oblivion")
    expect(html).not.toContain("B2B Portal")
  })

  it.each(["default", "store"])("keeps B2B Portal for %s", (id) => {
    expect(headerFor(id)).toContain("B2B Portal")
  })

  it("points the login accent at the white-label primary colour only", () => {
    expect(buildTenantThemeCss(tenant("devb2b").branding)).toContain("--login-accent: var(--primary)")
    expect(buildTenantThemeCss(tenant("store").branding)).not.toContain("--login-accent")
  })

  it("makes no quote promises", () => {
    const files = [
      "app/login/page.tsx",
      "components/login/how-it-works-dialog.tsx",
      "components/login/store-login-shell.tsx",
      "components/portal-login-shell.tsx",
      "lib/brand/tenants.ts",
    ]
    for (const file of files) expect(readFileSync(file, "utf8"), file).not.toMatch(/quot(es?|ing)\b(?!;)|Get Quote/i)
  })
})
