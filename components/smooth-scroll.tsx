"use client"

import { useEffect } from "react"
import Lenis from "lenis"
import "lenis/dist/lenis.css"

const shouldPreventSmoothScroll = (node: HTMLElement) =>
  Boolean(
    node.closest("[data-lenis-prevent]") ||
      node.closest("[data-lenis-prevent-wheel]") ||
      node.closest("[data-lenis-prevent-touch]") ||
      node.closest("[role='dialog']") ||
      node.closest("[role='listbox']") ||
      node.closest("[role='menu']"),
  )

const isPageScrollLocked = () =>
  document.body.hasAttribute("data-scroll-locked") ||
  document.body.style.overflow === "hidden" ||
  Boolean(document.querySelector('[role="dialog"][data-state="open"]'))

let activeLenis: Lenis | null = null

export const scrollPageTo = (top: number) => {
  if (activeLenis) {
    activeLenis.scrollTo(top, { duration: 0.8 })
    return
  }
  window.scrollTo({ top, behavior: "smooth" })
}

export const SmoothScroll = () => {
  useEffect(() => {
    const lenis = new Lenis({
      allowNestedScroll: true,
      prevent: shouldPreventSmoothScroll,
    })
    activeLenis = lenis

    let frameId = 0
    const handleFrame = (time: number) => {
      lenis.raf(time)
      frameId = requestAnimationFrame(handleFrame)
    }

    const handleScrollLockChange = () => {
      if (isPageScrollLocked()) {
        lenis.stop()
        return
      }
      lenis.start()
    }

    const observer = new MutationObserver(handleScrollLockChange)
    observer.observe(document.body, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: ["data-scroll-locked", "data-state"],
    })

    // Body only: watching inline styles across the subtree would fire on every animation.
    const bodyStyleObserver = new MutationObserver(handleScrollLockChange)
    bodyStyleObserver.observe(document.body, { attributes: true, attributeFilter: ["style"] })

    handleScrollLockChange()
    frameId = requestAnimationFrame(handleFrame)

    return () => {
      observer.disconnect()
      bodyStyleObserver.disconnect()
      cancelAnimationFrame(frameId)
      if (activeLenis === lenis) activeLenis = null
      lenis.destroy()
    }
  }, [])

  return null
}
