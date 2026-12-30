export const createDebouncer = <T>(run: (value: T) => void, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: { value: T } | null = null

  const cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    pending = null
  }

  return {
    call(value: T) {
      cancel()
      pending = { value }
      timer = setTimeout(() => {
        cancel()
        run(value)
      }, ms)
    },
    cancel,
    /** Cancel and return the value that had not run yet. */
    take(): T | undefined {
      const value = pending?.value
      cancel()
      return value
    },
  }
}
