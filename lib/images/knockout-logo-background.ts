const WHITE_MIN = 240
const WHITE_CHROMA = 14

const isLightBackground = (data: Uint8Array, index: number, minimum: number) => {
  const red = data[index]
  const green = data[index + 1]
  const blue = data[index + 2]
  const alpha = data[index + 3]
  if (alpha <= 16) return false
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  return min >= minimum && max - min <= WHITE_CHROMA
}

const dilateMask = (
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
) => {
  const horizontal = new Uint8Array(width * height)
  const output = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0
      const start = Math.max(0, x - radius)
      const end = Math.min(width - 1, x + radius)
      for (let sample = start; sample <= end; sample += 1) {
        if (mask[y * width + sample]) {
          value = 1
          break
        }
      }
      horizontal[y * width + x] = value
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0
      const start = Math.max(0, y - radius)
      const end = Math.min(height - 1, y + radius)
      for (let sample = start; sample <= end; sample += 1) {
        if (horizontal[sample * width + x]) {
          value = 1
          break
        }
      }
      output[y * width + x] = value
    }
  }

  return output
}

const erodeMask = (
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number
) => {
  if (radius <= 0) return mask
  const horizontal = new Uint8Array(width * height)
  const output = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 1
      for (let sample = x - radius; sample <= x + radius; sample += 1) {
        if (sample < 0 || sample >= width || !mask[y * width + sample]) {
          value = 0
          break
        }
      }
      horizontal[y * width + x] = value
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 1
      for (let sample = y - radius; sample <= y + radius; sample += 1) {
        if (sample < 0 || sample >= height || !horizontal[sample * width + x]) {
          value = 0
          break
        }
      }
      output[y * width + x] = value
    }
  }

  return output
}

const floodFromEdges = (
  width: number,
  height: number,
  canVisit: (pixel: number) => boolean
) => {
  const visited = new Uint8Array(width * height)
  const queue: number[] = []

  const enqueue = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const pixel = y * width + x
    if (visited[pixel] || !canVisit(pixel)) return
    visited[pixel] = 1
    queue.push(pixel)
  }

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0)
    enqueue(x, height - 1)
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(0, y)
    enqueue(width - 1, y)
  }

  while (queue.length > 0) {
    const pixel = queue.pop()
    if (pixel == null) break
    const x = pixel % width
    const y = Math.floor(pixel / width)
    enqueue(x + 1, y)
    enqueue(x - 1, y)
    enqueue(x, y + 1)
    enqueue(x, y - 1)
  }

  return visited
}

/**
 * Removes a light outer canvas while keeping white that belongs inside the logo.
 * Small gaps in a logo frame are sealed first so the fill does not leak inward.
 */
export const knockoutLogoPixels = (
  data: Uint8Array,
  width: number,
  height: number
): number => {
  if (!width || !height) return 0

  const foreground = new Uint8Array(width * height)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const index = pixel * 4
    if (data[index + 3] > 16 && !isLightBackground(data, index, WHITE_MIN)) {
      foreground[pixel] = 1
    }
  }

  const radius = Math.max(6, Math.round(Math.min(width, height) * 0.07))
  const sealed = erodeMask(dilateMask(foreground, width, height, radius), width, height, radius)

  const exterior = floodFromEdges(width, height, (pixel) => {
    if (sealed[pixel]) return false
    const index = pixel * 4
    return data[index + 3] === 0 || isLightBackground(data, index, WHITE_MIN)
  })

  const interior = new Uint8Array(width * height)
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (!exterior[pixel]) interior[pixel] = 1
  }

  // Pull the protected core just inside the sealed edge so outer white can be cleared
  // without eating the logo fill.
  const core = erodeMask(interior, width, height, 3)

  const reached = new Uint8Array(width * height)
  const queue: number[] = []
  const enqueueReached = (pixel: number) => {
    if (reached[pixel] || foreground[pixel] || core[pixel]) return
    const index = pixel * 4
    if (data[index + 3] > 16 && !isLightBackground(data, index, WHITE_MIN)) return
    reached[pixel] = 1
    queue.push(pixel)
  }

  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (exterior[pixel]) enqueueReached(pixel)
  }

  while (queue.length > 0) {
    const pixel = queue.pop()
    if (pixel == null) break
    const x = pixel % width
    const y = Math.floor(pixel / width)
    const neighbors = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      enqueueReached(ny * width + nx)
    }
  }

  let cleared = 0
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (!reached[pixel]) continue
    const index = pixel * 4
    if (!isLightBackground(data, index, WHITE_MIN)) continue
    data[index + 3] = 0
    cleared += 1
  }

  cleared += clearOuterWhiteAroundFrame(data, width, height)
  return cleared
}

const clearOuterWhiteAroundFrame = (
  data: Uint8Array,
  width: number,
  height: number
) => {
  let minX = width
  let maxX = -1
  const ink = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = y * width + x
      const index = pixel * 4
      if (data[index + 3] > 16 && !isLightBackground(data, index, WHITE_MIN)) {
        ink[pixel] = 1
        if (x < minX) minX = x
        if (x > maxX) maxX = x
      }
    }
  }

  if (maxX < minX) return 0

  const frameRows = new Uint8Array(height)
  let frameRowCount = 0
  for (let y = 0; y < height; y += 1) {
    let left = false
    let right = false
    for (let x = minX; x < Math.min(width, minX + 10); x += 1) {
      if (ink[y * width + x]) left = true
    }
    for (let x = Math.max(0, maxX - 9); x <= maxX; x += 1) {
      if (ink[y * width + x]) right = true
    }
    if (left && right) {
      frameRows[y] = 1
      frameRowCount += 1
    }
  }

  if (frameRowCount < 8) return 0

  const before = new Uint8Array(width * height)
  let remainingWhite = 0
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    before[pixel] = data[pixel * 4 + 3]
    if (isLightBackground(data, pixel * 4, WHITE_MIN)) remainingWhite += 1
  }

  const reached = new Uint8Array(width * height)
  const queue: number[] = []
  const enqueue = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    const pixel = y * width + x
    if (reached[pixel] || ink[pixel]) return
    const index = pixel * 4
    if (frameRows[y] && isLightBackground(data, index, WHITE_MIN)) return
    if (data[index + 3] > 16 && !isLightBackground(data, index, WHITE_MIN)) return
    reached[pixel] = 1
    queue.push(pixel)
  }

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0)
    enqueue(x, height - 1)
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(0, y)
    enqueue(width - 1, y)
  }

  while (queue.length > 0) {
    const pixel = queue.pop()
    if (pixel == null) break
    const x = pixel % width
    const y = Math.floor(pixel / width)
    enqueue(x + 1, y)
    enqueue(x - 1, y)
    enqueue(x, y + 1)
    enqueue(x, y - 1)
  }

  let cleared = 0
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (!reached[pixel]) continue
    const index = pixel * 4
    if (!isLightBackground(data, index, WHITE_MIN)) continue
    data[index + 3] = 0
    cleared += 1
  }

  const center = Math.floor(height / 2) * width + Math.floor(width / 2)
  const centerWasFilled = before[center] > 16
  const leaked = centerWasFilled && data[center * 4 + 3] === 0
  const removedTooMuch = remainingWhite > 0 && cleared > remainingWhite * 0.55

  if (!leaked && !removedTooMuch) return cleared

  for (let pixel = 0; pixel < width * height; pixel += 1) {
    data[pixel * 4 + 3] = before[pixel]
  }
  return 0
}
