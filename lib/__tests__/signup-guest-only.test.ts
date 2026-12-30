import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import SignUpPage from "@/app/signup/page"

const auth = vi.hoisted(() => ({ value: { isAuthenticated: false, isLoading: false } }))
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "", style: {} }) }))
vi.mock("@/lib/auth/context", () => ({ useAuth: () => auth.value }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }), usePathname: () => "/signup" }))

const render = () => renderToStaticMarkup(createElement(SignUpPage))

beforeEach(() => {
  auth.value = { isAuthenticated: false, isLoading: false }
})

describe("signup is for guests (BUG-33)", () => {
  it("shows the form to a guest", () => {
    expect(render()).toContain("Register your business")
  })

  it("does not show the form to a signed-in user", () => {
    auth.value = { isAuthenticated: true, isLoading: false }
    expect(render()).not.toContain("Register your business")
  })

  it("does not flash the form while the session is being checked", () => {
    auth.value = { isAuthenticated: false, isLoading: true }
    expect(render()).not.toContain("Register your business")
  })
})
