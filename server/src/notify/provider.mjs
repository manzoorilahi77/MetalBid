/* ---------------------------------------------------------------------------
   Outbound messages (one-time codes, recovery links).

   The channel provider is a business decision (D7: which e-mail/SMS vendor, and
   the DLT templates SMS needs in India). Until it is made, this module is the
   seam: callers say WHAT to send; the driver decides HOW.

     OTP_DRIVER=console   prints the message to the server log. Development only.
     OTP_DRIVER=memory    keeps messages in `outbox`. Used by the tests.
     OTP_DRIVER=none      refuses. The default in production, so a server that
                          has no real provider says "not available" instead of
                          pretending to have sent something.

   A real driver is one more branch in `deliver`; nothing else changes.
--------------------------------------------------------------------------- */
import { env } from '../config/env.mjs'

const PRODUCTION = (process.env.NODE_ENV ?? env.NODE_ENV) === 'production'

export const outbox = []

const driver = () => process.env.OTP_DRIVER ?? env.OTP_DRIVER ?? (PRODUCTION ? 'none' : 'console')

export const deliveryAvailable = () => driver() !== 'none'

/** @param {{channel: 'email', to: string, kind: string, subject: string, text: string}} message */
export async function sendMessage(message) {
  const d = driver()
  if (d === 'memory') { outbox.push({ ...message, at: Date.now() }); return }
  if (d === 'console') {
    console.log(`[notify:${message.kind}] to ${message.to} — ${message.subject}\n${message.text}`)
    return
  }
  throw Object.assign(
    new Error('Messages cannot be sent from this server yet'),
    { status: 503, code: 'delivery_unavailable', expected: true })
}
