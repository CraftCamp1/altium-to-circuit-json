import type { AltiumRecord } from "altiumts"

export function isOwnedRecordVisible(
  {
    ownerPartId,
    ownerPartDisplayMode,
  }: {
    ownerPartId: number | undefined
    ownerPartDisplayMode: number | undefined
  },
  componentRecord: AltiumRecord,
): boolean {
  const currentPartId = componentRecord.getNumber("CURRENTPARTID") ?? 1
  const currentDisplayMode = componentRecord.getNumber("DISPLAYMODE") ?? 0
  // Non-positive part IDs are shared across the component's parts and modes.
  if (ownerPartId !== undefined && ownerPartId <= 0) return true
  return (
    (ownerPartId === undefined || ownerPartId === currentPartId) &&
    (ownerPartDisplayMode ?? 0) === currentDisplayMode
  )
}
