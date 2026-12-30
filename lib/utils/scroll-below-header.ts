const siteHeaderHeight = (): number => {
  const siteHeader = document.querySelector<HTMLElement>("header.site-chrome")
  return Math.ceil(siteHeader?.getBoundingClientRect().height ?? 0)
}

export const scrollBelowSiteHeader = (
  id: string,
  behavior: ScrollBehavior = "smooth",
): boolean => {
  const section = document.getElementById(id)
  if (!section) return false

  const top = section.getBoundingClientRect().top + window.scrollY - siteHeaderHeight()
  window.scrollTo({ top: Math.max(0, top), behavior })
  return true
}
