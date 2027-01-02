# Development Progress

## Phase 1: Planning and architecture
Completed. Architecture document approved 22 November 2026.

## Phase 2: Project initialisation (complete)

### Installed versions (as reported by the tools on 22 November 2026)

| Tool | Version |
|---|---|
| Node.js | 26.13.1 |
| npm | 11.11.0 |
| Git | 2.55.0.windows.5 |
| Express | 5.3.0 |
| React and React DOM | 19.3.1 |
| Vite | 8.3.8 |
| @vitejs/plugin-react | 6.3.0 |

MongoDB was not installed at the time of Phase 2 (done in Phase 3).

### Implemented
- npm workspaces monorepo (client and server)
- .gitignore protecting secrets, dependencies and build output
- Express server with GET /api/v1/health
- React + Vite client with storefront and agent entry pages
- First design variables and focus styling in global.css

### Tests performed and results
- .gitignore: .env and node_modules are ignored, .env.example is not. Passed.
- Server: started and /api/v1/health returned success JSON in the browser. Passed.
- Client production build: both entry pages built without warnings. Passed.
- Client pages (storefront and agent) displayed in the browser in dev mode, with readable text at 200% zoom and no errors, as reported by the project owner. Passed.
- Colour contrast and screen-reader checks: not yet performed (Phase 17).

### Outstanding
- Add automated tests (Phase 3 onwards).

## Phase 3: MongoDB connection and identity models (complete)

### Installed versions (as reported by the tools on 22 November 2026)

| Tool | Version |
|---|---|
| MongoDB Server | 8.0.8 |
| mongosh | 2.3.1 |
| Mongoose | 9.12.3 |
| Vitest | 5.1.2 |

### Done
- OnVendorsite replica set rs0 running on port 27018. isWritablePrimary
  returned true.
- Server connects to the database before listening. The health route reports
  database connected or disconnected.
- Permission list, role and status constants, and the User model.

### Tests performed and results
- Health route with database running showed "database":"connected". Passed.
- Server with database stopped failed to start with ECONNREFUSED and a clear
  message. Passed.
- Transactions on the replica set: a completed transaction kept its data and a deliberately failed one rolled back (server/scripts/check-transactions.js). Passed.
- User model tests (11 tests, Vitest, against the onvendorsite_test database): validation, unique email, unique phone, permission rules and password hash hiding. Passed.

### Not done yet
- Sessions, login attempts, invitations (Phase 4).
- Access control on the database (required before staging and production).

## Phase 4: Authentication and security (in progress)

### Installed versions (as reported by npm on 26 November 2026)

| Library | Version |
|---|---|
| Zod | 4.6.7 |
| Supertest | 7.3.2 |

### Step 1: Password hashing
- Argon2id via node:crypto with our own PHC-string wrapper
  (server/src/modules/auth/password.service.js).
- 15 automated tests passed (random salts, right and wrong password, Unicode
  normalisation, tampered and malformed hashes, rehash detection, length
  rules).
- Hash timing on the development computer on 26 November 2026, five runs: hash
  261 to 312 ms, verify 256 to 303 ms (64 MiB, 3 passes, 1 thread). Settings
  confirmed for development. Re-measure on production hardware, and check peak
  memory when several logins arrive at once.
- Not verified: compatibility of our stored format with other Argon2 software,
  because no independent reference value was tested. This does not matter
  while only our code reads these hashes.
- Before deployment: re-check the Node documentation stability label for
  argon2, and review memory settings against production hosting limits.

### Step 2: Customer registration
- POST /api/v1/auth/register (customer only), Zod validation (strict objects),
  neutral duplicate handling, Nigerian phone normalisation, consent records
  (policyVersion draft-0, not final legal text), JSON error handler,
  10 KB body limit.
- 46 automated tests passed across the project at this step (20 new: 4 phone,
  16 registration).
- Not verified: response-time equality between new and duplicate
  registrations (both paths hash the password, but timing was not measured).
- Outstanding before launch: rate limiting, security headers and CORS, phone
  ownership verification, legal text.

### Step 3: Email verification
- Verification codes (decision 19), email adapter with console and memory
  providers (decision 20), activation on email verification for customers only
  (decision 21).
- Endpoints: POST /api/v1/auth/verify-email and /resend-verification.
- New settings: CODE_HMAC_SECRET (at least 32 characters, required) and
  EMAIL_PROVIDER. The server refuses to start in production until a real email
  provider exists.
- Known limitation: resend and verify responses are identical, but response
  TIME can still reveal which emails are waiting for verification, because only
  those trigger an email. To be fixed with a background job queue before launch.
- Not yet done: rate limiting by IP address, real email provider, SMS and phone
  verification, email deliverability setup (SPF, DKIM), legal text.
- Test result (26 November 2026): 62 tests passed (16 new verification tests).
  A Mongoose deprecation warning for the "new" option was fixed by using
  returnDocument: 'after'.
- Manual check (26 November 2026): registration and resend printed verification
  emails through the console adapter. An older code was rejected, and the
  newest code activated the account. Passed.

### Remaining in Phase 4 (not started)
- Step 4: login, sessions and refresh tokens (design awaiting approval).
- Step 5: progressive failed-login delay.
- Role and permission middleware.
- Rate limiting by IP, security headers and CORS.
- MFA for admins, first-admin setup command and invitations.
### Step 4: Login and sessions
- Database-backed sessions with hashed opaque tokens (decisions 22 to 28),
  portal-specific HttpOnly cookies, refresh rotation with reuse detection,
  Origin allowlist and derived CSRF tokens, portal-to-role binding.
- Endpoints: POST /api/v1/auth/login, /refresh, /logout, /logout-all and
  GET /api/v1/auth/session.
- New library: cookie-parser 1.4.7 (as reported by npm on 27 November 2026).
- Test result: 100 tests passed (38 new: 9 portal settings, 4 tokens, 25
  sessions). A first run had 18 failures caused by a mistake in the test file
  (database hooks scoped to one block), which was fixed.
- Manual check: login, session lookup and logout with curl against the
  development server. Login and session lookup returned 200 with HttpOnly cookies. The first by-hand logout check on 27 November 2026 was invalid (placeholder and expired token). A controlled re-run the same day passed: session 200 before logout, 401 after, and the database showed revokedReason logout. One earlier session from that morning stayed unrevoked for an unexplained reason (the logout request may not have sent its cookies) and was revoked by hand.
- Known gaps: NO failed-login delay or rate limiting yet (Step 5), so login
  must not be used for real accounts. NO MFA yet, so no admin or staff accounts
  may be created. No CORS headers or security headers yet. Cookies are Secure
  only in production, because development uses http, and this is untested.
  Login response timing for unknown versus known emails has not been measured.
  req.ip is not yet correct behind a proxy (trust proxy setting needed at
  deployment). Cookie behaviour in real browsers has not been tested.
### Step 5: Failed-login delay and rate limits
- Per-account delay (decisions 29 to 31, 33 to 35): atomic counting before the
  password check, 15-second steps from the third failure, capped by
  LOGIN_MAX_DELAY_SECONDS, reset on success or after 24 hours, one counter for
  all portals, keyed hash of the email, 429 with Retry-After, and a background
  alert email after 5 failures.
- Per-IP limits (decision 32) on login, register, verify-email and
  resend-verification, stored in MongoDB with hashed addresses.
- New settings: LOGIN_MAX_DELAY_SECONDS, TRUST_PROXY (required in production),
  optional RATE_LIMIT_*_MAX.
- Test result (27 November 2026): 125 tests passed in 10 files (25 new: 16
  login throttle, 9 rate limit). A first run had one failure caused by a wrong
  expectation in my test (60 failures give 870 seconds, not the 900 cap), which
  was corrected. The test that sends ten guesses at once let exactly three be
  evaluated.
- Manual check with curl on 27 November 2026 passed: two wrong passwords returned 401 with no wait, the third returned 401 with Retry-After 15, the fourth returned 429, and after 16 seconds the right password returned 200.
- Not verified: the IP limit numbers are guesses to be tuned. Behaviour behind
  a real proxy (TRUST_PROXY) is untested. Fixed windows allow up to twice the
  limit across a boundary. Failure records for random emails are bounded only by
  IP limits and automatic expiry. The alert email is not a full audit trail.
  Response timing for known versus unknown emails at login is not measured.
- Still open in Phase 4: password reset (must work during a lock), role and
  permission middleware, security headers and CORS, MFA, first-admin command,
  invitations.

### Step 6: Password reset

- Reset by emailed 8-digit code (decisions 36 to 40): POST
  /api/v1/auth/forgot-password and /reset-password. Codes are keyed hashes in
  the verificationcodes collection with purpose password_reset, valid 15
  minutes, 5 attempts counted atomically, 60-second resend wait, 5 per hour.
- A reset changes the password, revokes every session of the account, clears any
  login lock and sends a "password changed" notice. It does not log the person
  in. Only active accounts can reset.
- New per-IP limits: forgot-password 10 per hour, reset-password 20 per 15
  minutes (guesses, configurable).
- Test result (27 November 2026): 144 tests passed in 11 files (19 new).
- Manual check with curl on 27 November 2026 passed: the code email and the
  "password changed" email appeared in the console, the new password logged in
  (200) and the old one was refused (401).
- Not verified: the all-or-nothing behaviour of the reset transaction under a
  mid-way failure is not tested directly. Response time can still hint that an
  email has an account (fix with a background job queue before launch). Email is
  the only recovery path.
- Still open in Phase 4: role and permission middleware, security headers and
  CORS, MFA, first-admin command, invitations.

### Step 7: Permission checks, security headers and CORS

- requireRole and requirePermission middleware (decision 41), helmet security
  headers for a JSON API (decision 42), and CORS with an explicit allowlist of
  the six portal origins (decision 43). HTTPS redirects and the real trust
  proxy behaviour are deferred to deployment (decision 44).
- New libraries: helmet 8.3.0 and cors 2.8.6 (as reported by npm on 28
  November 2026).
- Test result (28 November 2026): 165 tests passed in 13 files (21 new: 11
  permission checks, 10 headers and CORS).
- Manual check with curl on 28 November 2026 passed: the hardened headers
  appeared with no HSTS line, a portal origin received credentialed CORS
  headers, and a made-up origin received none.
- Not verified: HSTS in a real production setup (only tested in a test app), and
  behaviour in a real browser, because no portal calls the API yet. The
  permission checks are not used by any real route yet, so they are tested only
  with a small test-only app.
- Still open in Phase 4: MFA, first-admin command, invitations.

### Step 8: MFA with authenticator apps

- TOTP with otplib 13.6.0 (decision 45), half-open sessions for MFA accounts
  (46), secrets encrypted with AES-256-GCM using MFA_ENCRYPTION_KEY (47),
  per-account failure counter, session attempt limit and replay protection
  (48, 54), recovery codes (49, 53), turning off and lost devices (50) and the
  six endpoints under /api/v1/auth/mfa/ (51). MFA is mandatory for staff and
  admin and optional for other roles. Setup returns the secret as plain text
  as well as an otpauth link, for blind users (51).
- New setting: MFA_ENCRYPTION_KEY (32 random bytes, base64). New per-IP limit
  for the MFA routes: 30 per 15 minutes (a guess, configurable).
- Test result (29 November 2026): 223 tests passed in 18 files (31 new MFA
  endpoint tests, 12 pending-session tests, 5 field tests, 4 counter tests, 6
  encryption tests). One early failure was a wrong expectation in my test and
  was replaced by a stricter check of the raw database record.
- Manual check with Google Authenticator on 29 November 2026 passed: the app
  accepted the secret entered by hand, enrolment completed with 10 recovery
  codes, the second step at login accepted a fresh code, and a reused code was
  refused. The test account was deleted afterwards.
- Not verified: QR scanning (the server draws no QR image), other
  authenticator apps, recovery-code login by hand, and disabling or
  regenerating by hand. Recovery-code behaviour is covered only by automated
  tests. The MFA encryption key has no rotation or managed storage yet
  (deployment task). A lost device with no recovery codes needs the
  server-side reset command, which does not exist yet (Step 9).
- Still open in Phase 4: first-admin command and invitations (Step 9).

### Step 9: Invitations, first admin and MFA reset

- Admin, staff and agent accounts exist only by invitation (decisions 55 to 63).
  The first administrator comes from the server command npm run admin:create,
  which creates an invitation and prints the one-time link. Invitations are
  managed at /api/v1/invitations and accepted at /api/v1/invitations/accept.
  Inviting an administrator needs the admin role, the admins.invite permission
  and a current authenticator code. A person can grant only permissions they hold.
- The MFA reset command (npm run mfa:reset) clears an account's MFA, revokes its
  sessions and emails the owner. It never changes the password.
- Test result (29 November 2026): 250 tests passed in 20 files (27 invitation and
  reset tests, 23 + 4).
- Manual checks on 29 and 30 November 2026 passed: the first-admin command refused
  incomplete input, created an invitation (admin role, 48 hours, source
  server_command) and refused a third address once an admin existed. Accepting
  the link created an active admin with no MFA. The MFA reset command refused a
  mismatched confirmation and an unknown address, then reset and emailed the
  owner. The test data was deleted afterwards.
- Found by hand testing and fixed: two leftover first-admin invitations could each
  have created an administrator (decision 63).
- Not verified: invitation management by hand with a staff inviter (covered by
  automated tests only), the accept page (the React portals do not exist yet),
  and the audit trail (there is no audit log yet, so both commands print an AUDIT
  line only).
- Phase 4 is complete for code, with these items still open: a real email
  provider, QR scanning and other authenticator apps, recovery-code login by hand,
  a background job queue to equalise response times, key management and rotation
  for MFA_ENCRYPTION_KEY, HSTS behaviour in production, and the audit log module.

## Phase 5: Customer Storefront (in progress)

### Sub-step 1: tooling and shell

- Installed (as reported by npm on 30 November 2026): react-router 8.5.3, jsdom
  31.0.1, @testing-library/react 16.3.3, @testing-library/user-event 14.6.13,
  @testing-library/jest-dom 8.0.0, axe-core 4.14.1. React 19.3.1, Vite 8.3.8 and
  Vitest 5.1.2 were already installed.
- Built: the storefront shell (header, main navigation, footer, skip link), the
  home and not found pages, colour and spacing tokens, base and layout CSS, a Page
  component that sets the document title and moves focus to the h1 after a route
  change (not on first load), an axe-core helper and the test setup. The storefront
  entry is now index.html (decision 65). The dev server is fixed to port 5173.
- Test result (30 November 2026): 25 client tests passed in 2 files (16 colour
  checks computed from tokens.css, 9 shell tests). The production build lists
  index.html and agent.html with no warnings.
- Manual check in Chrome on 30 November 2026 passed: the page loads, the skip link
  appears on the first Tab and moves focus into the content, a wrong address shows
  the not found page and its link works, the layout holds at 200% zoom, and a
  refresh on /nowhere shows the app's own not found page.
- Not verified: the neutral palette is a placeholder until brand colours are
  chosen. The colour checks are calculated from the token values, not measured on
  the rendered page. No screen reader has been used yet (NVDA is to be installed
  for the final accessibility pass). Behaviour in browsers other than Chrome is
  untested. Nothing yet calls the API.

### Sub-step 2: shared UI components

- Built: Button, TextField, Alert and ErrorSummary, a components.css stylesheet and
  a test file. A busy Button stays in the Tab order and says it is disabled
  instead of using a native disabled button, and it ignores clicks, so it cannot
  submit a form twice. TextField ties the label, hint and error to the input, and
  the error starts with a hidden "Error:" text. Alert starts every message with a
  text label and uses role alert for errors and role status for the rest.
  ErrorSummary lists links to the broken fields and takes focus only when the form
  raises a submit signal, never on first render.
- Test result (1 December 2026): 46 client tests passed in 3 files (21 new: 5
  Button, 7 TextField, 3 Alert, 4 ErrorSummary, 2 axe checks of a form with and
  without errors).
- Two early failures: a test of mine pressed Tab after clicking a button, which
  moved focus away (test fixed); and the error text ran into its "Error:" label
  with no space in the accessible description, a real flaw in TextField (component
  fixed, test kept).
- Not verified: the components appear on no page yet, so their look, their focus
  rings and their behaviour with real assistive technology are unchecked. Colour
  contrast is calculated from the tokens, not measured on rendered pages.

### Sub-step 3: API client and auth context

- Built (decisions 69 to 71): a fetch wrapper that sends cookies, the X-Portal header
  and an in-memory CSRF token on writes, returns { ok, status, data } or
  { ok: false, status, error } and never throws for HTTP, network or timeout
  errors; one shared refresh with a retry on 401, a wait-and-retry on 409, and the
  lock countdown from 429; a VITE_API_URL setting (development default
  http://localhost:4000, required and https in production, and a production
  build fails without it); and an AuthProvider with the states loading,
  signedOut, pendingMfa and signedIn plus a connectionProblem flag.
- Test result (1 December 2026): 77 client tests passed in 8 files (31 new: 5
  address settings, 18 API client in three files, 8 auth context). The production
  build succeeds with VITE_API_URL set and fails with a clear message without it.
- Two early problems, both mine: a hand-patched test left broken brackets, and a
  long pasted test file was cut off partway through. The client tests were split
  into short files with a small shared helper, so each paste is easy to verify.
- Not verified: the real-browser check. Mocked tests cannot show that Chrome, the
  cookies and the CORS headers agree. That check, with the database, API and
  storefront running together, is still to do. Anonymous visitors cost one extra
  refresh request at page load (accepted). The production API address is still a
  proposal and is not confirmed.    

### Sub-step 3, real-browser check (2 December 2026)

- Found by this check and fixed (decision 72): the API dev server restarted in the
  middle of the first full request after each start, because plain node --watch
  also watched node_modules and a library loaded for the first time. Chrome
  reported "Failed to fetch". The empty-body probes returned 400 only because they
  never reached the library. The same iconv-lite restart line appeared in the API
  window on 26 and 27 November and was wrongly dismissed as harmless. Not caused
  by CORS or by browser extensions (checked in a normal and an Incognito window).
- Passed in Chrome (normal and Incognito), from the page at localhost:5173 to the
  API at localhost:4000, with requests typed by hand in the console: a plain GET, a
  full registration, a duplicate registration (same 202 answer, and the owner
  notice email), resend, email verification, login (the Set-Cookie header was
  invisible to JavaScript), a session check with the stored HttpOnly cookies,
  refresh, a write without the security token (403 CSRF_TOKEN_INVALID), the same
  write with it (200, so the CORS allowlist lets X-CSRF-Token through the
  preflight), logout everywhere, and a session check afterwards (401). The test
  accounts were deleted.
- Not verified: the cookie attributes (Path, Secure, SameSite) were not inspected in
  Chrome's own cookie panel (automated tests cover them). The storefront's own
  api-client.js has not run in a browser yet, because every call above was typed
  by hand. Other browsers are untested. Everything ran over plain http on
  localhost, so Secure cookies and HSTS are untested in a browser.

### Sub-step 4: register and verify email

- Built (decisions 73 to 75): the Checkbox component, the draft Terms and Privacy
  pages, the register screen, the verify email screen, shared form validation and
  helpers, and "Create account" in the main navigation. Page now accepts a
  focusSignal so a screen can move focus to its heading when content changes in
  place. The register form checks the obvious things in the browser, places server
  field errors on the matching inputs, shows one "Show passwords" checkbox, opens
  the legal links in a new tab and carries the email to the verify screen in the
  router's memory. The verify screen sends the code without spaces, shows a
  60-second countdown for a new code with polite announcements, and uses the
  server's wait time on a 429.
- Test result (3 December 2026): 131 client tests passed in 14 files (54 new in
  this sub-step: 6 Checkbox, 5 legal pages, 11 + 5 form helpers, 14 register, 13
  verify). The production build succeeds. One test failed once, on a bad assertion
  of mine (it expected one status region, and the page correctly has two). The
  line was removed.
- Manual check in Chrome on 3 December 2026, reported by the project owner as
  passing: keyboard-only use of the register form (heading focus, visible focus
  outline, error summary taking focus, summary links moving focus into fields,
  Space on checkboxes), a real registration and email verification through the
  real screens against the real API, a repeat registration with the same email
  showing the same verify screen, a wrong code showing the error, and 200% zoom.
  This was the first browser run of the storefront's own api-client.js. The test
  account was deleted afterwards.
- Known gap: the "Log in" link after verifying leads to the not found page until
  sub-step 5 adds the login screen.
- Not verified: the cookie attributes in Chrome's own cookie panel, the 429 and
  countdown behaviour against the real API, other browsers, any screen reader (NVDA
  is to be installed for the final pass), and the rendered colour contrast (only
  computed from the tokens). The legal pages are drafts and the company
  information, policy and terms are still to be supplied (decision 75).

### Sub-step 5: log in, the MFA step, log out and the account page

- Built (decisions 76 to 80): sign-in state for the whole storefront (App wraps
  everything in the auth provider), a header that shows Log in and Create account when
  signed out and Account and Log out when signed in, route guards (/account needs a
  session, login and register send signed-in people to /account, a half-open session
  goes to /login/verify), a safe return path (only paths inside the site, never a
  sign-in page), the login screen, the MFA second step with a recovery-code option,
  and the account page with "Log out" and "Log out of all devices". A countdown hook
  announces the wait politely at the start and at 30, 10 and 0 seconds.
- Found by failing tests and fixed: logging out from a guarded page ended on /login
  instead of the home page, because the route guard redirected during the same
  update (decision 80, a real bug); the lock wait appeared three times on the login
  screen (the alert now shows only the server's message); the "login has ended"
  screen did not move focus and did not tell the provider the session was gone
  (decision 78); and several tests read the page title or focus before the page had
  settled (the tests now wait).
- Test result (5 December 2026): 185 client tests passed in 21 files (54 new in
  this sub-step). The production build succeeds.
- Manual check in Chrome on 5 December 2026, reported by the project owner as
  passing from start to finish: registering and verifying a real account through
  the real screens, an empty login form, wrong passwords and the lock countdown,
  a successful login to the account page, the header changing, staying signed in
  after a reload, logging out to the home page, a guarded address while signed out
  being sent to login and back, and logging out of all devices. The test account
  was deleted afterwards.
- Not verified: the MFA second step in a browser (a customer cannot turn MFA on
  until sub-step 5b, so only the mocked tests and the earlier server tests cover
  it), any screen reader (NVDA is to be installed for the final pass), other
  browsers, the rendered colour contrast, and the cookie attributes in Chrome's own
  panel. There is no forgot-password link until sub-step 6.

### Sub-step 6: forgot and reset password

- Built (decisions 81 to 83): /forgot-password and /reset-password (both redirect
  signed-in people), a "Forgot your password?" link on the login page, the reset
  validation (email, 8-digit code, new password, confirmation), a "Send a new code"
  button with a 60-second countdown and polite announcements, the server's wait on a
  429, and a success page that says every device was logged out. The email travels in
  the router's memory. Neutral wording is used throughout, because the server answers
  the same whether or not an account exists.
- Test result (6 December 2026): 216 client tests passed in 25 files (31 new: 5
  reset validation, 9 forgot page, 13 reset page, 4 resend). The production build
  succeeds.
- Manual check in Chrome on 6 December 2026, reported by the project owner as working
  from beginning to end: a real account made through the real screens, the forgot
  link by keyboard, the empty form, a real reset email with an 8-digit code, a wrong
  code refused, the right code accepted, the old password refused and the new one
  accepted, and a full reset while the login was locked (decision 35), followed by a
  login with the newest password. The report also covered the 200% zoom request but
  did not itemise it. The test account was deleted afterwards.
- Not verified: any screen reader (NVDA is to be installed for the final pass), other
  browsers, the rendered colour contrast and the cookie attributes in Chrome's own
  panel. Reset emails are printed by the console adapter, so real email delivery is
  untested (no real email provider exists yet).

  ### About Us and the home page

- Built (decisions 84 to 86): /about with the approved text from Part 24 of the
  blueprint, stored in client/src/content/about-content.js. One h1, h2 for Our
  Mission, Our Vision, What We Do, Our Values and Our Commitment, h3 for the five
  audiences, and the six values as a definition list. It links to the Terms and
  Privacy pages and contains no contact details, address or registration numbers,
  because none were supplied. "About Us" is in the main navigation. The home page
  says honestly that nothing can be bought yet and links to About Us, and to
  creating an account for signed-out visitors only.
- Test result (6 December 2026): 231 client tests passed in 27 files (15 new: 12
  About Us, 3 home page). The production build succeeds.
- Manual check in Chrome on 6 December 2026, reported by the project owner as
  working as expected, including at 200% zoom. A separate keyboard-only pass was
  requested but not itemised in the report.
- Open question for the owner (decision 85): the approved text describes the finished
  marketplace (secure payments, delivery network, verification network), and most of
  that is not built yet. The text is used as approved. Whether to add a short "we are
  still building this" note is the owner's decision.
- Not verified: any screen reader (NVDA is to be installed for the final pass), other
  browsers, and rendered colour contrast. Company contact details, the final policy and
  the final terms are still to be supplied (decision 75).

### Sub-step 5b: customer two-step verification

- Built (decisions 87 to 91): /account/security, linked from the account page; the
  three-step turn-on flow (the key shown as plain text in groups of four with an
  authenticator setup link, a code field, then the 10 recovery codes shown once with a
  Copy button and a required "I have saved my recovery codes" box); forms for new
  recovery codes and for turning it off, each needing the password and a current code;
  the auth provider's reloadSession; and unique heading ids in ErrorSummary. The side
  effects (other devices logged out, each code usable once) are stated on the page.
- Test result (7 December 2026): 266 client tests passed in 31 files (35 new: 7
  RecoveryCodes, 7 PasswordCodeForm, 11 setup, 10 manage). The production build
  succeeds.
- Manual check in Chrome on 7 December 2026 with a real authenticator app on the
  owner's phone (the app was not named in the report), reported as passing for every
  numbered point and at 200% zoom: setting up with the key typed by hand, turning it on,
  the recovery codes and the saved-codes box, another device logged out, logging in and
  entering a code at the verification page for the first time in a browser, a wrong
  code, logging in with a recovery code and the same code refused a second time, new
  recovery codes, and turning it off. The test account was deleted afterwards.
- Closes items listed as unverified in Phase 4: the MFA second step, recovery-code
  login, regenerating and disabling are now seen working in a browser for customers.
- Not verified: QR scanning (the server draws no QR image, open item), authenticator
  apps other than the one used, a screen reader (NVDA is to be installed for the final
  pass), other browsers, and rendered colour contrast.

### Palette: terracotta

- The owner chose the terracotta sample palette on 8 December 2026 and it is now in
  client/src/styles/tokens.css. The three sample palette files and their test were
  deleted. All 15 contrast pairs are checked by tokens.test.js on the real file (266
  client tests pass in 31 files, 10 December 2026), and the production build succeeds.
- A proposed rename to V-City Mall and a VCT monogram logo were cancelled on 8 December
  2026 because the owner learned "V-City" is already trademarked (decision 92). The name
  stays OnVendorsite. A trademark search for "OnVendorsite" is recommended before any
  domain or branding is paid for.
- Not verified: how the terracotta palette looks in a browser (not yet reported), the
  rendered contrast, and any screen reader.

### Screen reader pass, round 1 (NVDA)

- Tested by the owner on 11 December 2026 with NVDA (from nvaccess.org, version not
  reported) in Chrome: the home page (page title, skip link, headings, landmarks) and the
  register page (heading read after navigation, field labels, hints and required state,
  the two checkboxes, the empty-form error summary and its links moving focus to the
  fields). The owner reported all nine steps as passing. The wording NVDA spoke was not
  reported, so these are pass reports and not recorded transcripts.
- Not verified: pages not yet tested (login, verify email, forgot and reset password,
  account, security, About Us, legal pages), other screen readers (JAWS, VoiceOver on
  iPhone and Mac, TalkBack on Android), other browsers, mobile use, and the look of the
  terracotta palette in a browser.

### Screen reader pass, round 2 (NVDA)

- Tested by the owner on 11 December 2026 with NVDA in Chrome: the login page (title,
  heading, field labels, show password, the empty-form error summary, the wrong-password
  error), the lock countdown (including the spoken updates and the held Log in button),
  the account page (headings, how the details are read, the Manage link) and logging out
  to the home page. The owner reported "everything pass". The wording NVDA spoke was not
  reported, so these are pass reports and not recorded transcripts. The cleanup afterwards
  showed the lock counters had been cleared by the successful login.
- Not verified: the verify email, forgot and reset password, About Us, legal, security and
  second-step pages with a screen reader; other screen readers; other browsers; mobile use;
  and the look of the terracotta palette in a browser (not yet reported).

### Screen reader pass, round 3 (NVDA)

- Tested by the owner on 12 December 2026 with NVDA in Chrome: the verify email page
  (heading, prefilled email, code field and hint, the new-code countdown and its spoken
  updates, a wrong code, the success page), forgot and reset password (headings, fields,
  a mismatched confirmation, the success page and its message), the About Us page
  (heading levels, the values read as terms and descriptions) and a draft legal page. The
  owner reported everything as passing. The wording NVDA spoke was not reported, so these
  are pass reports and not recorded transcripts.
- Not verified: the security page and the second login step with a screen reader (round 4),
  other screen readers (JAWS, VoiceOver on iPhone and Mac, TalkBack on Android), other
  browsers, mobile use, and the look of the terracotta palette in a browser (not yet
  reported).

### Screen reader pass, round 4 (NVDA) and the palette check

- Round 4, reported by the owner on 17 December 2026 as done and passing: the security page
  and the second login step with NVDA in Chrome (the heading and the warning about other
  devices, the setup key read aloud, a wrong code, the recovery code list and the Copy
  button, the saved-codes box, logging in with a code and with a recovery code, the two
  named regions for new codes and turning it off, and turning it off). The wording NVDA
  spoke was not reported, in particular for the setup key (step 3), the recovery list (step
  5) and the copy confirmation (step 6). Whether a blind person can type the key into an
  authenticator app by ear is therefore reported as working but not recorded.
- The owner confirmed on 17 December 2026 that everything looks fine in the terracotta
  palette on /register (empty submit), /login and /about, in the Tab focus outline and at
  200% zoom.
- The NVDA pass on the storefront is complete for NVDA and Chrome only.
- Not verified: other screen readers (JAWS, VoiceOver on iPhone and Mac, TalkBack on
  Android), other browsers, mobile use, and real-world use by a blind customer.

## Phase 6: vendor registration and verification (in progress)

### 6.1a: encryption keys, field encryption and the audit log

- Built (decisions 93 to 101): two new keys, DATA_ENCRYPTION_KEY and DOCUMENT_ENCRYPTION_KEY
  (every key must differ from every other secret, checked at start-up); field encryption
  (AES-256-GCM, a random value per field, bound to the record and field, with masking); and
  an append-only audit log with a fixed list of actions, detail names that look like secrets
  refused, and IP addresses stored only as keyed hashes.
- Test result (18 December 2026): 269 server tests passed in 22 files (19 new: 9 field
  encryption, 10 audit log). The tests confirm the audit log refuses every update and delete
  route in our code, including re-saving a loaded record.
- Not verified: protection against the raw database driver (database-level control comes with
  production access control), key rotation (none yet), and whether a failed audit write
  really stops a sensitive action, because nothing calls the audit log yet.

### 6.1b: private document vault and vendor categories

- Built (decisions 94 and 101): a local encrypted document vault (AES-256-GCM, a random value
  per file, the storage key bound in as authenticated data, random 32-character storage keys,
  files written under a temporary name and renamed, never overwritten, the vault folder
  server/storage/ ignored by Git and checked with git check-ignore); getDocumentVault(),
  which gives tests a folder in the system temp area; and a Category model (slug, name,
  parent, active, sort order) with the 14 default categories from the blueprint, an
  idempotent seed that never undoes an admin's edits, and the command npm run
  categories:seed.
- Test result (18 December 2026): 289 server tests passed in 24 files (20 new: 13 vault, 7
  categories). One earlier test run printed nothing at all and the next printed the full
  result, and the cause is not known. The seed command was run by hand once against the
  development database and added 14 categories. A second run adding none is covered by the
  automated tests.
- Not verified: the vault's wiring in getDocumentVault() (the tests build their own vault),
  the real vault folder on disk, key rotation (none yet), and anything about file types or
  sizes, which belong to 6.3.

### 6.2a: vendor accounts

- Built (decision 102, amending decision 21): POST /api/v1/vendor/register with the same fields,
  neutral duplicate answer and limits as customer registration but its own rate-limit counter;
  the role is fixed by the server; SELF_REGISTERED_ROLES (customer and vendor) now decides who
  email verification and the "please verify your email" login message apply to, and admin,
  staff and agent accounts can never be activated that way.
- Test result (19 December 2026): 299 server tests passed in 25 files (10 new vendor
  registration tests). One existing test was changed: the "non-customers are never activated"
  test now uses an agent, because vendors verify.
- A first attempt used sed edits, and a sed replacement removed two lines of app.js, so 11
  suites could not load (112 tests ran, all passed). App.js and verification.service.js were
  replaced whole, and edits to existing files are now given as whole files.
- Not verified: a vendor logging in by hand at the vendor portal (there is no vendor portal
  yet, only the API), and what Phase 7 will do to stop an unapproved vendor from selling.

### 6.2b: the vendor application (drafts and sections)
- Built (decisions 103 to 109): the Application model (status, a live flag, a unique partial
  index allowing one live application per vendor, previousApplicationId), strict validation for
  the four sections, encrypted storage and masked views of the ID number, bank account number
  and guarantor phones and addresses, saving each section with one atomic update that touches
  only that section and only while the application is draft or changes_requested, starting an
  application with its audit record in one transaction, GET and POST /api/v1/vendor/application
  and POST /api/v1/vendor/application/{personal,business,bank,guarantors}, and the public
  category list GET /api/v1/public/categories (cacheable for five minutes).
- Test result (19 December 2026): 333 server tests passed in 29 files (34 new: 5 model, 10
  starting, 15 sections, 4 public categories). The tests confirm that a failed audit write
  creates no draft, that two simultaneous starts create one, that protected values are encrypted
  in the raw database and never returned, and that each vendor sees only their own application.
- Not verified: nothing has been tried by hand (there is no vendor portal yet, only the API), the
  indexes on the development database (checked separately), saving has no per-address rate limit
  (open item, decision 109), a protected value can be replaced but not removed from a draft (open
  item), the formats for the CAC number, TIN and ID number (length and characters only), and the
  bank account number rule of 10 digits, to be confirmed with Paystack in Phase 10.

### 6.3a: documents
- Built (decisions 110 to 117): five document kinds with their limits (8 MiB, 10 files), upload
  as the raw request body with no multipart library, file type found from the first bytes and
  never from a claimed type or name (no file name is stored), encrypted storage in the vault
  with a database record, slots that enforce the counts and replacement, audit records written
  in the same transaction as the record, upload and removal limits per address (30 per 15
  minutes) and a section-save limit (120 per 15 minutes, closing the open item in decision 109),
  and the routes to upload, list and remove.
- Test result (21 December 2026): 379 server tests passed in 34 files (46 new since 6.2b: 5
  rules, 7 file type, 6 record, 17 upload, 11 list and remove). The tests confirm that nothing
  is left behind when the audit write or the vault fails, that a late status change still wins
  inside the transaction, that a disguised file is refused, that each vendor reaches only their
  own files, and that an 8 MB file is refused with 413.
- Not verified: uploading from a browser (there is no vendor portal yet), the real vault folder
  server/storage/documents (the tests use a temporary folder), virus scanning (open risk), a
  cleanup job for encrypted files left behind when a vault delete fails (open item), and only
  the first bytes of a file are checked, so a damaged file with a valid start is accepted.
- The push to GitHub failed on 20 December 2026 (no network). The commits 692b333 and this
  one are waiting to be pushed.

### 6.3b: the checks, submitting, withdrawing and the history

- Built (decisions 118 to 122): the automated checks (GET /api/v1/vendor/application/checks:
  every required field and document, the ID not expired, the two guarantors different from each
  other and from the applicant, one file never used for two documents, the category still
  active), POST .../submit (the checks run again inside the transaction, then one atomic change
  to awaiting_assignment with a history line, an audit record and a receipt email),
  POST .../withdraw (until an agent is assigned), GET .../history (from, to and when only), and
  a vendor-notifications file for the two emails.
- Test result (22 December 2026): 414 server tests passed in 37 files (35 new since 6.3a: 14
  checks, 10 submit, 11 withdraw). The tests confirm that a failed audit write leaves the draft
  and the history untouched, that two simultaneous submits end with exactly one winner, that
  an application cannot be changed once submitted, and that a failed email never fails a
  submit.
- Not verified: anything by hand (there is no vendor portal yet, only the API), the receipt
  email by anything but the memory provider, guarantors matched by name and phone only (a
  different spelling or a second phone number gets past, a reviewer judges the rest), the
  history cannot be changed by our code but direct database writes bypass it, and ID cards are
  not read.
- The pushes to GitHub are still waiting (no network on 20 and 21 December). Commits 692b333,
  379dc10 and this one are waiting.

## 6.4: the review workflow (API only)

### 6.4a: reviewer access and assigning
- Built (decisions 123, 124, 127 and 128): three new permissions (applications.view,
  applications.assign, applications.reveal); the review routes under /api/v1/review (a paged list
  of submitted applications, the detail with protected values masked exactly as the applicant
  sees them, the list of active agents with their open cases, and assigning an agent); assigning
  with its history line (first assignment only), audit entry in the same transaction and emails
  to the agent and, the first time, the vendor; new indexes for the reviewer list and an agent's
  queue.
- Test result (22 December 2026): 440 server tests passed in 39 files (26 new: 12 access, 14
  assigning). The tests confirm that drafts and never-submitted applications are invisible to
  reviewers, that staff without the permission and admins without the permission are refused (no
  admin bypass), that a failed audit write changes nothing and sends nothing, that two
  simultaneous assignments both succeed with one vendor email, and that applicants never learn
  who the agent is.
- Not verified: anything by hand (staff accounts need two-step verification and agents arrive by
  invitation, so this is checked by automated tests only until the screens exist), the emails by
  anything but the memory provider, and what a real second assignment at the same instant does
  beyond the one test.
- Open item before production: permissions are stored on an account when it is created, so admin
  accounts made before 22 December 2026 do not hold the three new permissions. A fix-up command is
  needed.

### 6.4b part 1: the agent's own cases

- Built (decision 129): routes under /api/v1/agent for the role agent at the agent portal only: a
  paged list of the agent's own assigned cases (oldest assignment first) and a detail view. An
  agent sees a case only while it is assigned to them and its status is assigned or report_received,
  so access ends when the case is reassigned or decided, and every other case, draft or unknown id
  gets one identical not-found answer. The detail is the reviewer's view with less: no applicant
  email, no actors in the history, no assignment details. The Application model gained a reports
  array (added to and never overwritten), which nothing writes to yet.
- Test result (23 December 2026): 450 server tests passed in 40 files (10 new). One test failed first
  because it asked for an address containing ../.. which the HTTP client rewrote into a different
  path before sending. The test now sends the dots encoded.
- Not verified: anything by hand (agents arrive by invitation and there are no agent screens yet), and
  the reports array, which is untested until part 2.
- Open question (decision 129): how an agent gets the guarantors' phone numbers. Decision 127 said
  agents can never reveal protected values "because they call guarantors from the documents", which
  is wrong, since the phone numbers are protected values and not printed on any document.

### 6.4b part 2: the agent's report

- Built (decisions 130 and 131): POST /api/v1/agent/applications/:id/report (recommendation, a
  four-item checklist, notes of up to 2,000 characters required unless the recommendation is approve),
  one atomic change from assigned to report_received with the report appended to reports, a history
  line and an audit entry in the same transaction, one report per round, the agent's own not-found
  rule, and GET /api/v1/review/applications/:id/reports for reviewers with applications.view.
- Test result (23 December 2026): 464 server tests passed in 41 files (14 new). The tests confirm that
  a failed audit write changes nothing, that two simultaneous reports leave exactly one, that notes
  never reach the applicant or the audit log, that earlier rounds survive a later report, and that an
  agent sees only their own reports.
- Not verified: anything by hand (no agent screens yet), and no email is sent when a report arrives
  (reviewers find reports by status, an open item). Reading reports is not audited, the same as
  viewing masked details.
- The five commits that were waiting were pushed on 23 December 2026 (00d6ac5..aa6a390).

### 6.4b part 3: the guarantor contact look-up

- Built (decisions 132 and 133): POST /api/v1/agent/applications/:id/guarantor-contacts. An agent gets
  both guarantors' names, phone numbers and addresses, only on their own case while the status is
  assigned, never the ID number or the bank account number. The audit record sensitive.revealed (the
  reason and a count, never a value) is written before anything is returned, and if it fails nothing is
  shown. The body must be empty, other cases get the identical not-found answer, and a case that already
  has a report answers 409 NOT_AVAILABLE.
- Test result (23 December 2026): 477 server tests passed in 42 files (13 new). The first run failed 8
  tests with a MongoDB "path collision" because I asked for the guarantors object and four fields inside
  it in one request. The audit-failure test passed in that run for the wrong reason (it expects a 500 and
  the crash produced one), so it was re-checked after the fix.
- Not verified: anything by hand (no agent screens yet), and the reveal for staff and admin
  (applications.reveal) comes in 6.4d.

### 6.4c part 1: the decision
- Built (decision 134): POST /api/v1/review/applications/:id/decision, needing vendors.approve (no admin
  bypass). Approve, request changes or reject from report_received, and reject alone straight from
  awaiting_assignment. A message is required for request changes and reject and refused for approve. One
  atomic update sets the new status, stores lastDecision, appends a history line and writes the audit
  entry in the same transaction. A rejection clears the live flag, and approve and request changes keep
  it. The vendor gets an email that quotes the message for the last two. The Application model gained
  lastDecision.
- Test result (24 December 2026): 490 server tests passed in 43 files (13 new). The tests confirm that a
  failed audit write changes nothing and sends nothing, that two simultaneous decisions leave exactly one,
  that an applicant can fix and resubmit after a request for changes, that a rejected vendor can reapply,
  and that an approved vendor cannot start a second application.
- Not verified: anything by hand (staff accounts need two-step verification, and there are no staff
  screens yet). Approval does not yet let the vendor sell (Phase 7). The applicant cannot yet see the
  message in the application itself (part 2), only in the email.

### 6.4c part 2: who sees the decision
- Built (decision 135): the applicant's own view gains decision { outcome, message, at }, shown only
  while the status still matches the outcome, so the message disappears once the application is sent
  again, and it never says who decided. Reviewers always see lastDecision with the decider's name.
  Agents never see a decision or its message.
- Test result (25 December 2026): 498 server tests passed in 44 files (8 new). The tests confirm that
  an applicant sees the reason for a request for changes or a rejection, that a stale message never
  shows, and that agents see nothing of it.
- Not verified: anything by hand (no screens yet), and the format of the decision date in the response.

## 6.4d: documents and revealing values

### 6.4d part 1: downloading documents
- Built (decisions 136 and 137): POST .../documents/:documentId/download for reviewers (applications.view,
  no admin bypass, at /api/v1/review) and for agents (own case, only while the status is assigned, at
  /api/v1/agent). The file is read and decrypted first, the document.viewed audit record is written
  second, and the bytes are sent only if both worked, so a failed audit write sends nothing. The file goes
  out as an attachment with the stored type, nosniff, a sandbox Content-Security-Policy, no caching, and a
  name made only from the kind, the document id and an extension. Every case that is not reachable gets one
  identical not-found answer. Applicants cannot download their own documents. The owner delegated two
  choices on 26 December 2026: agent access ends when the report is sent, and downloads stay POST.
- Test result (26 December 2026): 515 server tests passed in 46 files (17 new). The tests confirm that
  the exact bytes come back for every kind, that a failed audit write sends nothing, that a missing file
  answers 500 and records nothing, and that an agent loses access the moment a report is in.
- Not verified: anything by hand (no screens), reading a damaged file with a valid start, and viewing
  a file in a browser. A dedicated download rate limit is an open item (it shares the section-save limit).

  ### 6.4d part 2: revealing full values
- Built (decision 138): POST /api/v1/review/applications/:id/reveal, needing both applications.view and
  applications.reveal (no admin bypass). One value from a fixed list of six (the ID number, the bank
  account number, and each guarantor's phone and address) and a reason from a fixed list of five. Only the
  requested value is loaded and decrypted, the sensitive.revealed audit record (field and reason, never the
  value) is written before the answer, and if it fails nothing is shown. A value never given answers 409,
  and one that cannot be read (including one moved to another field) answers 500 and records nothing. The
  limit is 30 per 15 minutes per address, or the section-save limit if that is lower.
- Test result (26 December 2026): 527 server tests passed in 47 files (12 new). The first run failed
  twice over: the new test file was saved in the review folder instead of the vendors folder (so none of
  its tests loaded), and two older rate-limit tests broke because the router read a limit setting that
  those tests do not provide. The router now falls back to the default.
- This finishes the review workflow on the server (6.4): reviewer list and detail, assigning, the agent's
  own cases and report, the guarantor look-up, the decision, who sees it, document downloads and revealing
  values.
- Not verified: anything by hand (no screens yet; staff need two-step verification and agents arrive by
  invitation), a dedicated reveal and download limit setting (open item), and the permission fix-up
  command for admin accounts made before 22 December (open item before production).

## Open items after the server side of Phase 6 (27 December 2026)

Before production:
- Admin accounts made before 22 December 2026 do not hold the three new application permissions. A
  fix-up command is needed.
- Download, reveal, report and guarantor look-up use the section-save limit with their own counters. Each
  should get its own setting.
- Document retention rules and the vendor agreement text and consent capture need a Nigerian lawyer. The
  registration form records consent to the Terms and the Privacy Policy only. Nothing records consent to a
  vendor agreement yet.
- Virus scanning of uploads (a file is checked only by its first bytes), and a cleanup job for encrypted
  files left behind when a vault delete fails.
- Key rotation for DATA_ENCRYPTION_KEY, DOCUMENT_ENCRYPTION_KEY and MFA_ENCRYPTION_KEY (none yet).
- Audit log protection against direct database writes (production access control).
- Real email provider (only the console adapter exists).
- The real vault (an encrypted local folder now) is replaced by a provider chosen at deployment.

Product gaps:
- No email is sent to reviewers when an agent's report arrives (they find it by status).
- A protected value (ID number, bank account number, guarantor phone or address) can be replaced but not
  removed from a draft.
- Agents cannot yet upload inspection evidence (Phase 11).
- Approval does not let a vendor sell: Phase 7 creates the real vendor profile.
- The bank name is free text until Paystack's bank list is used (Phase 10). The 10-digit bank account rule
  and the CAC, TIN and ID number formats are unconfirmed.
- Reviewer, agent and staff screens do not exist (Phases 11, 14 and 15). The review workflow has been
  tested by automation only.

## 6.5: the vendor portal (client)

### 6.5a: moving the shared screens
- Built (decision 139): the account and sign-in screens, their helpers and their tests moved from
  pages/storefront to features/account (28 files), and the draft Terms and Privacy pages to
  features/legal (3 files). Only the home page, About Us and the not found page stay in pages/storefront.
  The import in useCountdown and the page imports in App.jsx were updated, and nothing else changed.
- Test result (27 December 2026): the client tests are unchanged (266 tests in 31 files) apart from where
  they live, and the production build is the same size.
- Not verified in a browser: only that the tests and the build pass, since no behaviour was meant to change.

### 6.5a re-check and test settings (31 December 2026)
- Built: the server tests now blank every ORIGINS_ setting, so a value in .env cannot leak into them
  (decision 140), with a test that proves it (test-environment.test.js).
- Test result: 528 server tests in 48 files pass. 266 client tests in 31 files pass on the last full run
  (run in two halves). The production build works and lists index.html and agent.html.
- Open: the client tests are not fully reliable on the owner's computer. One full run failed 166 tests with
  "Invalid Chai property: toBeInTheDocument" (cause unknown, not seen again). Another failed 2 tests in
  RegisterPage.test.jsx, one on the 5-second limit, probably because the computer was busy.
- Decisions 144-146 (vendor portal shell, 6.5b) are recorded. The code follows in 6.5b below.

### 6.5b: the vendor portal shell (31 December 2026)
- Built (decisions 144-147): the vendor portal on port 5174 with its own page, header and API client, the
  shared account screens (registration goes to /vendor/register), and a home page showing the application
  status in plain words. Run it with: npm run dev:vendor --workspace client
- Fixed: logging in from a guarded page other than /account now returns there, on both portals.
- Client tests: 294 in 34 files. In the full run 293 passed and one in ResetPasswordPage.test.jsx hit the
  5-second limit. That file passed when run again alone. The build works and lists vendor.html.
- Server tests: all 528 in 48 files passed, but not in one run. They were split in three with separate
  databases, and the shards disturbed each other through the shared test vault folder. The six files that
  failed passed again with separate folders.
- Checked against the running API: 5174 is allowed, 5175 is refused, and the vendor portal is refused from
  5173. A refresh on any vendor address serves the vendor page.
- Checked by hand by the owner in a browser: register, verify, log in, refresh and log out all worked.
- Not verified yet: NVDA on the vendor screens (6.6).

### Client test time limit (31 December 2026)
- Changed: the client tests may take 15 seconds each instead of 5, because typing tests failed falsely when
  the computer was busy. No check was weakened.
- Test result: 294 client tests in 34 files pass (run in two halves).

### 6.5c-1: start, section list, personal and bank details (31 December 2026)
- Built (decision 148): a start, continue or make-the-changes step on the vendor home page, the list of
  sections at /application, and the personal and bank pages. Business and guarantors say "Not available yet".
- Test result: 328 client tests in 38 files pass (run in two halves). The build works. What the two forms
  send was also checked against the server's own validation rules. No server file changed, so the server
  tests were not run again.
- Open, to settle before 6.5e: the server needs an expiry date for every type of ID, but some IDs (believed
  to include the voter's card) may have none. Those vendors could not send an application.
- Checked by hand by the owner in a browser: starting, saving, the account number rule, keeping a saved
  number, the date rule, the unsaved warning and continuing all worked.
- Not verified yet: NVDA on these pages (6.6).

### 6.5c-2: business details and guarantors (1 January 2027)
- Built (decisions 142, 148 and 150): the last two pages of the application form. All four sections now
  follow each other with "Save and continue".
- Test result: 345 client tests in 40 files pass (run in two halves). The build works. What the forms send
  was also checked against the server's own validation rules. No server file changed, so the server tests
  were not run again.
- Checked by hand by the owner in a browser: all nine steps worked, including the location button, the
  guarantor phone rule and reopening saved pages.
- Not verified yet: NVDA on these pages (6.6).

### 6.5d: document upload (1 January 2027)
- Built (decision 151): the documents page, an upload method in the API client (raw file, 2-minute limit), and
  the progress of required documents in the section list. No server file changed.
- Test result: 368 client tests in 43 files pass (run in two halves). The build works.
- Also checked once with a temporary test: the real client code sent files to the real server code (every
  kind, replacing, too many files, a file of exactly 8 MB, removing, a wrong format) on a temporary database.
  The full server tests were not run again.
- Checked by hand by the owner in a browser: all nine steps worked (uploading, refusals, replacing, the limit
  of two ID files, keeping, removing, refreshing and the progress count).
- Not verified yet: a slow or lost connection in a real browser, and NVDA (6.6).

### 6.5e: check, send, withdraw and follow (1 January 2027)
- Built (decision 152): the check-and-send page, the withdraw page, and the status page with its history. On
  the server, the ID expiry date is now required only for a driver's licence and an international passport.
  This settles the open item from 6.5c-1.
- Server tests: 532 in 48 files pass (run in two halves, with separate databases and folders).
- Client tests: 393 in 45 files. In the full run 392 passed, and one in VendorHomePage.test.jsx did not find the
  error message in time. That file passed when run again alone. The build works.
- Also checked once with a temporary test: the real client code sent and withdrew an application through the
  real server code, with a voter's card that has no expiry date.
- Note: an earlier server run stopped because the computer's disk was full (MongoDB needs 500 MB free).
- Checked by hand by the owner in a browser: checking, fixing, sending and withdrawing worked. The database
  shows the sending and the withdrawal.
- Not verified yet: starting a new application after a withdrawal in a real browser (the database showed none
  when this was written; the automated tests cover it), a lost connection while sending in a real browser, and NVDA (6.6).

### 6.6: postponed (1 January 2027)
- The NVDA checklist for the vendor portal is written (45 steps) and has not been run. The owner moved it to
  the end of the project (decision 153). It must be done before launch.

## Phase 7: vendor dashboard and products

Parts: 7.1 store on approval, 7.2 dashboard and store profile, 7.3 branches, 7.4 images, 7.5 products on the
server, 7.6 product pages, 7.7 stock photo search, 7.8 public store and product pages.

### 7.1: the store behind an approved vendor (1 January 2027)
- Built (decision 154): the store record, created with the approval; GET /api/v1/vendor/store for the vendor's
  own store; the check that later store features will use (no route uses it yet); and the vendor:approve-test
  command. No client file changed, so the client tests were not run again.
- Server tests: 552 in 51 files pass (run in two halves, with separate databases and folders).
- The real command was also run on a temporary database: it refused a wrong email, a missing email and a
  database on another computer, changed nothing without a yes, and approved and created the store after a yes.
- Checked by hand by the owner: all eight steps worked (sending a new application, answering no, approving it
  with the command, the approved message on the home page, and the refusal to approve twice).

### 7.2: vendor dashboard and store profile (1 January 2027)
- Built (decision 155): the store on an approved vendor's home page, the store profile page at /store,
  POST /api/v1/vendor/store/profile, a reusable box for longer text, and a shared loading hook that the
  application pages now use too. The approval email has new wording.
- Server tests: 562 in 52 files pass (run in two halves, with separate databases and folders).
- Client tests: 411 in 48 files pass (run in two halves). In the first full run one older test failed because it
  read the page title before the page had set it. That test now waits for the title. The build works.
- Checked by hand by the owner: all eight steps worked (the home page, saving, the warning about unsaved changes,
  a text that is too long, and clearing a description).
- Not verified yet: NVDA (postponed, decision 153).

### 7.3a: branches on the server (1 January 2027)
- Built (decision 156): the branch record, its rules, and the addresses under /api/v1/vendor/store/branches to
  list, add, edit, close, reopen and choose the main branch. No screen uses them yet (7.3b).
- Server tests: 582 in 54 files pass (run in two halves, with separate databases and folders). Afterwards one
  small correction was made to an hours message, and only the 20 branch tests were run again. They pass.

### 7.3b: the branch pages (1 January 2027)
- Built (decision 156): the list of branches, the page that adds or edits one, and the number of branches on the
  home page. A button copies Monday's hours to the other weekdays. After a lost connection while adding, the
  page reads the real list before it says whether the branch was added.
- Client tests: 452 in 51 files pass (run in two halves). The build works. What the form sends, and the problems
  it finds, were also compared once with the server's own rules.
- Checked by hand by the owner: all nine steps worked (the empty form, filling in from the application, adding
  two branches, a name already used, hours past midnight, the main branch, closing, reopening and editing).
- Not verified yet: NVDA (postponed, decision 153).

### 7.4a: pictures on the server (1 January 2027)
- Built (decision 157): picture storage, checking and copying with the new library sharp, the picture library,
  the logo and the banner, and the public address of a picture. Branches now use the same turn-taking code.
- Server tests: 608 in 57 files pass (run in two halves, with separate databases and folders). An earlier run was
  spoiled because the computer went to sleep, and was started again from the beginning.
- Open: npm audit reports a moderate problem in the MongoDB driver, which was there before. It is about OIDC
  login, which we do not use. Updating it is a separate step.

### 7.4b: the picture pages (1 January 2027)
- Built (decision 157): the picture library at /store/media (upload, search, filter, describe, delete), the choice
  of logo and banner on the store profile page, and both on the home page.
- Client tests: 477 in 53 files pass (run in two halves). The build works.
- Checked by hand by the owner, who reported the nine steps as working. The database shows four uploads, two
  deletions, and a logo and a banner chosen.
- Not verified yet: the database shows no saved change of a description and no change of the banner from middle
  to top or bottom, so those two are covered only by the automated tests. NVDA is postponed (decision 153).

### 7.5: products on the server (1 January 2027)
- Built (decision 158): the product and its combinations with their prices, the rules for publishing, and the
  addresses under /api/v1/vendor/store/products to list, show, add, change, publish, archive and delete. No
  screen uses them yet (7.6). The picture library now says when a product uses a picture.
- Server tests: 656 in 60 files pass (run in two halves, with separate databases and folders, and with more time
  for the database setup, because the computer was busy).
- Client tests: 478 in 53 files pass (run in two halves). The build works.
- Before launch: staff checks of products, and rules for health and wellness products.

### 7.6a: the product list and form (2 January 2027)
- Built (decision 159): the list at /store/products (search, filter, pages), the form that adds or changes a
  product with one price, its photos, publishing, archiving and deleting, and the number of products on the
  home page. Products with options can only be looked at until 7.6b.
- Client tests: 532 in 57 files pass (run in two halves). The build works. What the form sends was also compared
  once with the server's own rules. No server file changed, so the server tests were not run again.
- Checked by hand by the owner, who reported the ten steps as working. The database shows two products added,
  two saved changes (a description, and photos with their confirmation) and one product published.
- Not verified yet: the database shows no product archived or deleted and no saved change of a name or a price,
  so those are covered only by the automated tests. NVDA is postponed (decision 153).

### 7.6b: options and combinations (2 January 2027)
- Built (decision 159): up to three options in the product form, a price, a stock code and "For sale" for every
  combination, and one price for all. Products with options can now be changed.
- Client tests: 548 in 59 files pass (run in two halves). The build works. The form was compared once with the
  server's own rules, and what it sends was once saved, read back and published through the real server code in a
  temporary database. No server file changed, so the full server tests were not run again.
- Checked by hand by the owner, who reported the ten steps as working.
- Not verified yet: the database shows no product saved with options, and no saved product change since the 7.6a
  check, so saving options is covered only by the automated checks. NVDA is postponed (decision 153).
