# Sessions and token storage

## How it works today

| Token | Lifetime | Where it lives in the browser | Where it lives on the server |
|---|---|---|---|
| Access token (signed JWT) | 15 min customers, 5 min staff | JavaScript memory only | nowhere (verified by signature; the session family and `token_version` are checked on every request, so it dies at once when the session is revoked) |
| Refresh token (random) | 30 days; **30 minutes for a support session** (`IMPERSONATION_TTL_SECONDS`) | `localStorage` | hashed in `sessions`; rotated on every use; replay of an old one revokes the whole family |
| Saved administrator session during support (`ferrobid.impersonator`) | tab lifetime | `sessionStorage` | — |

Support sessions (an administrator signed in as a customer, with a written reason) have a fixed end time set when they start. Refreshing never extends it. When it passes, the refresh fails, `impersonation.expired` is written to the audit log, and the browser returns to the sign-in screen. Starting and returning are audited as `impersonation.start` and `impersonation.end`; the start entry records the end time.

## The residual risk

The refresh token is readable by any script running on the page. A cross-site-scripting bug would therefore let an attacker copy it and keep a session alive after the tab is closed. Mitigations already in place: the access token is not stored; refresh tokens rotate and replay is detected; staff access tokens are short; no `dangerouslySetInnerHTML` is used in the web app.

## Recommendation: HttpOnly cookie for the refresh token

Move the refresh token out of `localStorage` into a cookie the page cannot read:

```
Set-Cookie: fb_rt=<token>; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=<ttl>
```

* `POST /api/auth/login`, `/refresh`, `/impersonate`: set the cookie; stop returning `refreshToken` in the JSON body.
* `POST /api/auth/refresh` and `/logout`: read the cookie instead of the body; `logout` clears it.
* Browser: `fetch(..., { credentials: 'include' })` for the `/api/auth/*` calls; delete the `localStorage` read/write in `api/client.ts`.
* Server CORS: `credentials: true` with an explicit origin (never `*`), which is the case already because `ALLOWED_ORIGINS` is an allow-list.
* CSRF: because the cookie is only honoured on `/api/auth/refresh` and `/logout`, and those only return a new access token to the caller (which a cross-site page cannot read), the main risk is forced logout. Require a custom header (`X-Requested-With`) on those two routes and keep `SameSite` as strict as the deployment allows.

## Why it was not implemented in this pass

It would change the sign-in contract for every client, and it cannot be done safely without knowing the production topology:

1. **Same site or not.** If the web app and the API are on different registrable domains (for example a static host for the web app and a separate host for the API), the cookie must be `SameSite=None; Secure`, which browsers increasingly block as a third-party cookie. A cookie is only reliable when both share a site (for example `app.example.com` and `api.example.com`) or are served from one origin through a reverse proxy.
2. **HTTPS everywhere** is required for `Secure`; local development over `http://localhost` needs a different code path.
3. **Support sessions** use two refresh tokens in one tab (the administrator's and the borrowed one). A single cookie cannot hold both; the administrator's saved session would need a different mechanism (for example a server-side "return to administrator" endpoint).
4. **Existing tests and the smoke script** assert the JSON body shape.

Decision needed before building it: how the API and web app will be hosted in production. Once that is fixed, the change above is about a day of work including tests.
