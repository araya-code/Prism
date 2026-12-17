// BMP and ICO writers. Browsers can read both formats but cannot encode them.

/** Writes a 24-bit Windows bitmap. Transparent areas are blended onto white. */
export function encodeBmp({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray }): Blob {
  const row = Math.ceil(width * 3 / 4) * 4
  const buffer = new ArrayBuffer(54 + row * height)
  const view = new DataView(buffer)
  view.setUint16(0, 0x424d)
  view.setUint32(2, buffer.byteLength, true)
  view.setUint32(10, 54, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 24, true)
  view.setUint32(34, row * height, true)
  view.setInt32(38, 2835, true) // 72 DPI
  view.setInt32(42, 2835, true)
  const bytes = new Uint8Array(buffer)
  for (let y = 0; y < height; y++) {
    let target = 54 + (height - 1 - y) * row // rows are stored bottom up
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * 4
      const alpha = data[source + 3] / 255
      for (let channel = 2; channel >= 0; channel--) bytes[target++] = Math.round(data[source + channel] * alpha + 255 * (1 - alpha))
    }
  }
  return new Blob([buffer], { type: 'image/bmp' })
}

export const iconSizes = [16, 32, 48, 256]

/** Packs square PNG images into one Windows icon. */
export function encodeIco(images: { size: number; png: Uint8Array }[]): Blob {
  const header = new Uint8Array(6 + 16 * images.length)
  const view = new DataView(header.buffer)
  view.setUint16(2, 1, true)
  view.setUint16(4, images.length, true)
  let offset = header.length
  images.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index
    view.setUint8(entry, size % 256) // 0 stands for 256
    view.setUint8(entry + 1, size % 256)
    view.setUint16(entry + 4, 1, true)
    view.setUint16(entry + 6, 32, true)
    view.setUint32(entry + 8, png.length, true)
    view.setUint32(entry + 12, offset, true)
    offset += png.length
  })
  return new Blob([header, ...images.map(({ png }) => new Uint8Array(png))], { type: 'image/x-icon' })
}
