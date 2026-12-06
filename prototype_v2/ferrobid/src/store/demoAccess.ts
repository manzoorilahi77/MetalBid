/* ---------------------------------------------------------------------------
   Demo access (FB-006).

   The one-click role sign-in and its shared password are a convenience for a
   client demonstration and for the automated tests. They must never ship in a
   production bundle: this module is only reachable behind DEMO_ENABLED, which
   is a build-time constant (`VITE_DEMO=1`, or the test runner). In a normal
   build the bundler folds the flag to `false`, and everything below is dropped.
   `npm run check:bundle` fails the build pipeline if any of it survives.
--------------------------------------------------------------------------- */
import type { Role } from '../types'
import type { AnonymousRole } from './constants'

export const DEMO_ENABLED: boolean =
  import.meta.env.VITE_DEMO === '1' || import.meta.env.MODE === 'test'

/** Demo sign-in credentials: user ID -> role. Every account uses DEMO_PASSWORD. */
export const DEMO_LOGINS: Record<string, Exclude<Role, AnonymousRole>> = {
  'buy@gmail.com': 'buyer',
  'sell@gmail.com': 'seller',
  'field@gmail.com': 'field_exec',
  'executive@gmail.com': 'exec_manager',
  'auction@gmail.com': 'auction_manager',
  'finance@gmail.com': 'finance_admin',
  'sub@gmail.com': 'sub_admin',
  'ceo@gmail.com': 'ceo',
}
export const DEMO_PASSWORD = 'FerroBid@Dev2026'

/** Break-glass developer account used by the OFFLINE demo sign-in only. The real
 *  server never learns this pair from the client; it checks its own hash. */
export const BREAK_GLASS_ID = 'super@gmail.com'
export const BREAK_GLASS_PASSWORD = 'FamySys@123'
