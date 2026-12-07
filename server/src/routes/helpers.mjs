/* Small helpers shared by every route module. */
export { PRODUCTION } from '../config/env.mjs'

/** Wraps an async handler so a rejected promise becomes an error the handler in
 *  app.mjs renders, rather than an unhandled rejection that ends the process. */
export const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

/** Explicit "anybody may call this". Reads as a decision, not an omission. */
export const public_ = (req, _res, next) => next()
