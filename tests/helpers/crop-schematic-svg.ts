import { applyToPoint, fromString } from "transformation-matrix"

/** Crop the actual renderer output without changing its circuit geometry. */
export function cropSchematicSvg({
  svg,
  bounds,
}: {
  svg: string
  bounds: { x: number; y: number; width: number; height: number }
}): string {
  const encodedTransform = svg.match(
    /data-real-to-screen-transform="([^"]+)"/u,
  )?.[1]
  if (!encodedTransform)
    throw new Error("Missing schematic coordinate transform")
  const realToScreenTransform = fromString(encodedTransform)
  const topLeft = applyToPoint(realToScreenTransform, {
    x: bounds.x,
    y: bounds.y + bounds.height,
  })
  const bottomRight = applyToPoint(realToScreenTransform, {
    x: bounds.x + bounds.width,
    y: bounds.y,
  })
  const viewBox = [
    topLeft.x,
    topLeft.y,
    bottomRight.x - topLeft.x,
    bottomRight.y - topLeft.y,
  ].join(" ")
  const height = (800 * bounds.height) / bounds.width
  const cropped = svg.replace(/<svg\b[^>]*>/u, (tag) => {
    const opening = tag.replace(/\s(?:width|height|viewBox)="[^"]*"/gu, "")
    return opening.replace(
      />$/u,
      ` width="800" height="${height}" viewBox="${viewBox}" overflow="hidden">`,
    )
  })
  // The comparison helper removes the outer SVG; retain a nested crop viewport.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}">${cropped}</svg>`
}
