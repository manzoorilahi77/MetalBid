/* The photographs a Field Executive uploaded for a lot, for Operations to open.
   Shown only when connected to the API; offline or local mode shows nothing. */
import { useEffect, useState } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { listInspectionPhotos, openInspectionPhoto, type InspectionPhoto } from '../api/inspectionPhotos'

export function InspectionPhotos({ lotId }: { lotId: string }) {
  const [photos, setPhotos] = useState<InspectionPhoto[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    listInspectionPhotos(lotId)
      .then((rows) => { if (live) setPhotos(rows) })
      .catch(() => { if (live) setPhotos([]) })
    return () => { live = false }
  }, [lotId])

  if (photos.length === 0) return null
  return (
    <div className="mt-2.5 pt-2.5 border-t border-line">
      <div className="text-xs text-ink-faint mb-1.5">Uploaded photographs</div>
      <div className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <button key={p.id} type="button"
            onClick={() => openInspectionPhoto(p).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not open the photograph'))}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ember hover:underline">
            <ImageIcon size={13} /> Photo {i + 1}
          </button>
        ))}
      </div>
      {error && <div role="alert" className="text-xs text-danger mt-1">{error}</div>}
    </div>
  )
}
