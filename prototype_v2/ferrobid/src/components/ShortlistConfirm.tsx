/* Shortlisting a catalogue is a one-way step: once it is on the buyer's
   shortlist it stays there (the store refuses to remove it), so the buyer is
   asked before it happens. Shared by the catalogue page and the catalogue card. */
import { Button, Modal } from './ui'

export function ShortlistConfirmModal({ open, code, onClose, onConfirm }: {
  open: boolean
  code: string
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Shortlist this catalogue?">
      <p className="text-sm text-ink-muted">
        {code} will be added to your shortlist. <span className="font-semibold text-ink">A shortlisted catalogue is locked — it cannot be removed later.</span>{' '}
        You can then fund EMD against its lots.
      </p>
      <div className="flex justify-end gap-2 mt-5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={onConfirm}>Shortlist</Button>
      </div>
    </Modal>
  )
}
