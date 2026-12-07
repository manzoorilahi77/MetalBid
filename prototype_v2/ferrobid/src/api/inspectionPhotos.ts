/* Inspection photographs: real files, stored by the server (kind "inspection").

   Replaces the simulated "tap to capture" boxes. The photo is attached to the
   LOT rather than the report: the lot exists on the server already, whereas the
   report row is saved by the persistence queue a moment after the click. The
   server accepts the upload only from the Field Executive assigned to the lot's
   catalogue (or Operations / a Sub Admin) and checks the file's real type. */
import { apiDownload, apiGet, apiUpload, ApiError } from './client'

/** What the server accepts for an inspection photo (services/uploads.mjs). */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const PHOTO_MAX_BYTES = 15 * 1024 * 1024

export interface InspectionPhoto {
  id: string
  filename: string
  mime: string
  bytes: number
  uploadedAt: string
  url: string
}

/** Why a picked file cannot be used, or null when it is fine. */
export function photoProblem(file: File): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'Use a JPEG, PNG or WebP photograph.'
  if (file.size > PHOTO_MAX_BYTES) return 'That photograph is larger than 15 MB.'
  return null
}

/** Upload every chosen photo for a lot, one after another. Reports the number
 *  that failed through `onFail` so the inspector knows to retake them. */
export async function uploadInspectionPhotos(
  lotId: string, files: readonly File[], onFail: (message: string) => void,
): Promise<number> {
  let failed = 0
  let lastMessage = ''
  for (const file of files) {
    try {
      await apiUpload(file, { kind: 'inspection', entityType: 'lot', entityId: lotId })
    } catch (err) {
      failed += 1
      lastMessage = err instanceof ApiError ? err.message : 'The photograph could not be uploaded.'
    }
  }
  if (failed > 0) onFail(`${failed} of ${files.length} photographs were not saved. ${lastMessage}`)
  return failed
}

/** Inspection photographs filed against a lot (other kinds of file on the lot are left out). */
export async function listInspectionPhotos(lotId: string): Promise<InspectionPhoto[]> {
  const rows = await apiGet<(InspectionPhoto & { kind: string })[]>(
    `/api/uploads?entityType=lot&entityId=${encodeURIComponent(lotId)}`)
  return rows.filter((r) => r.kind === 'inspection')
}

/** The browser cannot send the Authorization header from a link, so open through fetch. */
export function openInspectionPhoto(photo: InspectionPhoto): Promise<void> {
  return apiDownload(photo.url, photo.filename)
}
