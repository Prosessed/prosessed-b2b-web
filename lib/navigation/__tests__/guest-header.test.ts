import { describe, expect, it } from "vitest"
import { resolveHeaderVariant } from "@/lib/navigation/header-variant"

describe("BUG-27 header on /contact", () => {
  it("gives signed-in users the normal header", () => {
    expect(resolveHeaderVariant("/contact", true, false)).toBe("app")
  })
  it("gives guests the guest header, after auth has loaded", () => {
    expect(resolveHeaderVariant("/contact", false, false)).toBe("guest")
    expect(resolveHeaderVariant("/contact", false, true)).toBe("pending")
  })
  it("leaves login, signup and other pages as they were", () => {
    expect(resolveHeaderVariant("/login", true, false)).toBe("guest")
    expect(resolveHeaderVariant("/signup", false, true)).toBe("guest")
    expect(resolveHeaderVariant("/products", false, false)).toBe("app")
  })
})
