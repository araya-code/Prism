export type SignatureBox = { left: number; top: number; width: number; height: number }

/** Size and position of a signature on the page as the reader sees it, in PDF points from the top left. */
export function signatureBox(page: { width: number; height: number }, percent: { x: number; y: number; width: number }, ratio: number): SignatureBox {
  let width = page.width * percent.width / 100
  let height = width * ratio
  if (height > page.height) { height = page.height; width = height / ratio }
  return {
    width,
    height,
    left: Math.min(page.width * percent.x / 100, page.width - width),
    top: Math.min(page.height * percent.y / 100, page.height - height),
  }
}

/** Converts that box to pdf-lib drawing coordinates, allowing for the page's crop box and rotation. */
export function signaturePosition(crop: { x: number; y: number; width: number; height: number }, angle: number, box: SignatureBox) {
  const bottom = box.top + box.height
  switch (angle) {
    case 90: return { x: crop.x + bottom, y: crop.y + box.left }
    case 180: return { x: crop.x + crop.width - box.left, y: crop.y + bottom }
    case 270: return { x: crop.x + crop.width - bottom, y: crop.y + crop.height - box.left }
    default: return { x: crop.x + box.left, y: crop.y + crop.height - bottom }
  }
}
