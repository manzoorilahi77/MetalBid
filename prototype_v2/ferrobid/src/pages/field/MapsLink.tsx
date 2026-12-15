/* "Open in Google Maps" for a yard. The catalogue carries a yard name and
   address but no coordinates, so this searches Google Maps for them — on a phone
   that opens the Maps app. A button rather than an <a> because the queue card it
   sits on is itself a link, and a link may not contain a link. */
import type { MouseEvent } from 'react'
import { Navigation } from 'lucide-react'
import { cx } from '../../components/ui'

export function yardMapsUrl(yardName: string, yardAddress?: string): string {
  const query = [yardName, yardAddress].filter(Boolean).join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

export function MapsLink({ yardName, yardAddress, className }: { yardName: string; yardAddress?: string; className?: string }) {
  const open = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    window.open(yardMapsUrl(yardName, yardAddress), '_blank', 'noopener,noreferrer')
  }
  return (
    <button type="button" onClick={open} aria-label={`Open ${yardName} in Google Maps`}
      className={cx('inline-flex items-center gap-1 text-xs font-semibold text-steel hover:underline', className)}>
      <Navigation size={12} /> Open in Maps
    </button>
  )
}
