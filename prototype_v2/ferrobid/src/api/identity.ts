/* ---------------------------------------------------------------------------
   Registration, verification and recovery - the client half of FB-007 / FB-038.

   Every call goes to the server; nothing here creates an identity locally. A
   successful verification stores the session the server returned, and the
   caller then asks the store to adopt it (adoptServerSession).
--------------------------------------------------------------------------- */
import { apiPost, setSession, ApiError } from './client'

export interface Outcome {
  ok: boolean
  error?: string
  code?: string
  /** Seconds before another code may be requested. */
  resendAfterSeconds?: number
  role?: string
  mustChangePassword?: boolean
}

const fail = (err: unknown, fallback: string): Outcome => {
  if (err instanceof ApiError) {
    return {
      ok: false, code: err.code,
      error: err.status === 0 ? 'Cannot reach the server. Check your connection and try again.' : err.message,
    }
  }
  return { ok: false, error: fallback }
}

export interface RegistrationInput {
  role: 'buyer' | 'seller'
  name: string; firm?: string; email: string; phone: string; password: string
  gstin?: string; pan?: string; acceptTerms: boolean
}

export async function registerRemote(input: RegistrationInput): Promise<Outcome> {
  try {
    const data = await apiPost<{ resendAfterSeconds?: number }>('/api/auth/register', input)
    return { ok: true, resendAfterSeconds: data.resendAfterSeconds }
  } catch (err) { return fail(err, 'Could not create the account') }
}

interface LoginResponse {
  accessToken: string; refreshToken: string; expiresIn: number
  user: { id: string; name: string; role: string }
  mustChangePassword?: boolean
}

export async function verifyOtpRemote(email: string, code: string): Promise<Outcome> {
  try {
    const data = await apiPost<LoginResponse>('/api/auth/verify-otp', { email, code })
    setSession({
      accessToken: data.accessToken, refreshToken: data.refreshToken,
      expiresAt: Date.now() + data.expiresIn * 1000, user: data.user,
    })
    return { ok: true, role: data.user.role, mustChangePassword: !!data.mustChangePassword }
  } catch (err) { return fail(err, 'Could not verify the code') }
}

export async function resendOtpRemote(email: string): Promise<Outcome> {
  try {
    const data = await apiPost<{ resendAfterSeconds?: number }>('/api/auth/resend-otp', { email })
    return { ok: true, resendAfterSeconds: data.resendAfterSeconds }
  } catch (err) { return fail(err, 'Could not send a new code') }
}

export async function forgotPasswordRemote(email: string): Promise<Outcome> {
  try {
    await apiPost('/api/auth/forgot', { email })
    return { ok: true }
  } catch (err) { return fail(err, 'Could not start the reset') }
}

export async function recoverPasswordRemote(email: string, code: string, newPassword: string): Promise<Outcome> {
  try {
    await apiPost('/api/auth/recover', { email, code, newPassword })
    return { ok: true }
  } catch (err) { return fail(err, 'Could not reset the password') }
}
