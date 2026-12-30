"use client"

import { useCallback, useRef } from "react"

const CONFETTI_COLORS = ["#27591d", "#5cab46", "#e0a12f", "#d9694f"]
const DOT_COUNT = 12
const DOT_DURATION_MS = 600
const PLUS_ONE_DURATION_MS = 800
const CART_BUMP_DURATION_MS = 300

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

const findHeaderCart = () =>
  document.querySelector<HTMLElement>("[data-cart-icon]")

const removeWhenDone = (element: HTMLElement, animation: Animation) => {
  const remove = () => {
    element.remove()
  }
  animation.onfinish = remove
  animation.oncancel = remove
}

const bumpHeaderCart = () => {
  const cart = findHeaderCart()
  if (!cart) return
  cart.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.25)" },
      { transform: "scale(1)" },
    ],
    { duration: CART_BUMP_DURATION_MS, easing: "ease-out" }
  )
}

const burstDot = (originX: number, originY: number, index: number) => {
  const dot = document.createElement("span")
  dot.setAttribute("aria-hidden", "true")
  dot.style.position = "fixed"
  dot.style.left = `${originX}px`
  dot.style.top = `${originY}px`
  dot.style.width = "8px"
  dot.style.height = "8px"
  dot.style.borderRadius = "50%"
  dot.style.background = CONFETTI_COLORS[index % CONFETTI_COLORS.length]
  dot.style.pointerEvents = "none"
  dot.style.zIndex = "80"
  dot.style.transform = "translate(-50%, -50%)"
  document.body.appendChild(dot)

  const angle = index * (Math.PI / 6)
  const animation = dot.animate(
    [
      { transform: "translate(-50%, -50%)", opacity: 1 },
      {
        transform: `translate(calc(-50% + ${Math.cos(angle) * 90}px), calc(-50% + ${Math.sin(angle) * 50}px)) scale(0.4)`,
        opacity: 0,
      },
    ],
    { duration: DOT_DURATION_MS, easing: "ease-out" }
  )
  removeWhenDone(dot, animation)
}

const risePlusOne = (originX: number, originY: number) => {
  const plusOne = document.createElement("span")
  plusOne.textContent = "+1"
  plusOne.setAttribute("aria-hidden", "true")
  plusOne.style.position = "fixed"
  plusOne.style.left = `${originX + 70}px`
  plusOne.style.top = `${originY - 24}px`
  plusOne.style.fontWeight = "700"
  plusOne.style.fontSize = "20px"
  plusOne.style.color = "#27591d"
  plusOne.style.pointerEvents = "none"
  plusOne.style.zIndex = "80"
  plusOne.style.transform = "translate(-50%, -50%)"
  document.body.appendChild(plusOne)

  const animation = plusOne.animate(
    [
      { transform: "translate(-50%, -50%)", opacity: 1 },
      { transform: "translate(-50%, calc(-50% - 70px))", opacity: 0 },
    ],
    { duration: PLUS_ONE_DURATION_MS, easing: "ease-out" }
  )
  removeWhenDone(plusOne, animation)
}

export const useAddToCartAnimation = () => {
  const addButtonRef = useRef<HTMLButtonElement>(null)

  const playAddToCartAnimation = useCallback((origin: DOMRect | null) => {
    if (prefersReducedMotion()) return

    bumpHeaderCart()
    if (!origin) return

    const originX = origin.left + origin.width / 2
    const originY = origin.top + origin.height / 2

    for (let index = 0; index < DOT_COUNT; index += 1) {
      burstDot(originX, originY, index)
    }
    risePlusOne(originX, originY)
  }, [])

  return { addButtonRef, playAddToCartAnimation }
}
