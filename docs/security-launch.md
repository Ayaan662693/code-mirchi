# Security and launch configuration

Code Mirchi uses Google OpenID Connect for all student sign-ins. Password registration, password login and phone OTP return HTTP 410 and cannot issue sessions. Existing password accounts can migrate automatically with a matching Gmail or Google Workspace address, retain their student ID and progress, and have legacy sessions revoked. Old sessions are never grandfathered into Google-verified access. An existing account already linked to a different Google subject cannot be reassigned by email.

Google tokens require a valid signature, issuer, audience, expiry, nonce, and verified email. Browser-bound OAuth state and PKCE protect the callback. Student cookies are HttpOnly and SameSite=Lax, with Secure required in production. Account deletion requires a Google sign-in in the last five minutes.

## Administrator setup

Run `npm run admin:setup` on a trusted local machine. It saves the administrator key and a separate TOTP secret in the private `.env` file (owner-readable only) and creates a temporary private HTML page containing an authenticator QR code. Scan it with your own authenticator app, then sign in through My account → Admin using both the access key and a fresh six-digit code. Delete the setup page after enrollment. Never commit or publish the page, `.env`, or a QR screenshot.

Each code can be used only once, including concurrent submissions. Sessions expire after one hour. The old `x-admin-key` shortcut does not authorize any route. Changing either administrator secret invalidates existing admin sessions. If the authenticator is lost, a server operator must replace `ADMIN_TOTP_SECRET` privately, rerun setup and enroll the replacement device; there is no unauthenticated recovery endpoint.

Events, hiring opportunities and public project blueprints can only be created with an authenticated MFA administrator session. Students can still track their private projects and publish their own team posts. Browser publish controls are hidden for non-admins; server authorization is authoritative.

## Browser and server controls

- Enforced nonce-based script CSP, blocked inline event handlers/eval, `frame-ancestors 'none'`, X-Frame-Options DENY, nosniff, restricted permissions and referrer policy.
- Inline styles remain allowed for the existing design; script nonces do not allow inline handlers. External module imports are currently served by esm.sh. PDF evaluation is disabled.
- Explicit public-file allowlist. Environment files, databases, arbitrary JSON, source files, test fixtures, backups and built server bundles are not served.
- JSON-only API bodies, body size limit, same-origin mutation checks, account ownership checks and persistent request limits. SQLite mode is a single-instance deployment; do not run replicas against independent database files.
- Production rejects insecure HTTP and requires an exact HTTPS origin, Google credentials, administrator MFA credentials, explicit trusted-proxy count, and persistent database/backup paths.

## Deployment checklist

Run `npm run launch:check`. A failed check is a launch blocker, not something to bypass by leaving NODE_ENV in development. Check the deployed HTTPS URL, login callback, session cookie flags and database persistence after a restart. Test restoration from a backup on separate storage. Keep production backups outside the Git repository and copy them to private off-host storage with a documented retention period. Never put database backups in public object storage.

The current SQLite server needs a persistent Node host. Vercel Functions do not provide that storage model: complete the selected external database migration or deploy the API on a persistent host before using Vercel publicly. A successful frontend build alone does not validate authentication or data persistence.

## Verification

`npm test` includes full-server tests in a temporary database for unauthenticated and student publication rejection, raw-key admin bypass, disabled password/phone endpoints, browser-bound Google callbacks, Google email verification, legacy-session rejection and data preservation, MFA/replay/logout, CSP nonces, private-file access, cross-origin requests and account isolation. Google is mocked cryptographically in these tests; live Google consent and production callback configuration still require a real sign-in.

`npm audit`, TypeScript checking and the production build run in CI. A clean dependency audit is not a guarantee against application bugs or unknown vulnerabilities.

## Repository history

Ignoring/deleting runtime files in a new commit does not erase prior commits. The repository history must be purged of database snapshots on all affected branches. Preserve other branch work, use an expected-head lease, and require collaborators to use fresh clones afterward. GitHub caches, forks and existing clones may retain old objects; coordinate removal with GitHub Support if sensitive data was exposed. Rotate any exposed credentials independently of history cleanup.
