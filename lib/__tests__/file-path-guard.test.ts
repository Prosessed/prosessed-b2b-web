import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GET as media } from "@/app/api/media/route"
import { GET as logo } from "@/app/api/logo/route"
import { getThumbnailImageUrl } from "@/lib/utils/image-url"

const host = "https://dev.prosessed.com"
const request = (route: string, src: string) =>
  new NextRequest(`http://localhost:3000/api/${route}?src=${encodeURIComponent(src)}`)
const upstream = (url: string) => {
  const response = new Response("x", { headers: { "content-type": "image/png" } })
  Object.defineProperty(response, "url", { value: url })
  return response
}

afterEach(() => vi.unstubAllGlobals())

describe("only /files/ and /private/files/ are proxied (BUG-29)", () => {
  const refused = ["/filesystem/x", "/files-private/x", "/files", "/files/../api/x", "/files/%2e%2e/api/x", "/files/..%2fapi/x", "/private/filesx"]

  it.each(refused)("media refuses %s without fetching it", async (path) => {
    const fetcher = vi.fn(async () => upstream(`${host}${path}`))
    vi.stubGlobal("fetch", fetcher)
    expect((await media(request("media", host + path))).status).toBe(403)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each(refused)("logo refuses %s without fetching it", async (path) => {
    const fetcher = vi.fn(async () => upstream(`${host}${path}`))
    vi.stubGlobal("fetch", fetcher)
    expect((await logo(request("logo", host + path))).status).toBe(403)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each(["/files/a%20b.png", "/private/files/caf%C3%A9.png"])("media still serves %s", async (path) => {
    vi.stubGlobal("fetch", vi.fn(async () => upstream(host + path)))
    expect((await media(request("media", host + path))).status).toBe(200)
  })

  it("media refuses a redirect that leaves the files folders", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => upstream(`${host}/api/method/x`)))
    expect((await media(request("media", `${host}/files/a.png`))).status).toBe(403)
  })

  it("image URLs outside the files folders are not sent to the proxy", () => {
    expect(getThumbnailImageUrl(`${host}/filesystem/x.png`, host)).not.toContain("/api/media")
    expect(getThumbnailImageUrl("/files/x.png", host)).toContain("/api/media")
  })
})
