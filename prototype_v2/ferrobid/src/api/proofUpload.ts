/* Attach payment proof to a deposit claim (D4).

   The claim is saved by the persistence queue a moment after the click, and the
   upload endpoint insists the claim exists and is the caller's. So a 404 in the
   first second is the queue not having flushed yet, not a real failure: wait and
   try again before giving up. */
import { apiUpload, ApiError } from './client'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function uploadProof(claimId: string, file: File, onFail: (message: string) => void): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await apiUpload(file, { kind: 'deposit_proof', entityType: 'depositClaim', entityId: claimId })
      return
    } catch (err) {
      const notYet = err instanceof ApiError && err.status === 404
      if (notYet && attempt < 5) { await sleep(700 * (attempt + 1)); continue }
      onFail(err instanceof ApiError ? err.message : 'The proof could not be uploaded. Send it to Finance directly.')
      return
    }
  }
}
