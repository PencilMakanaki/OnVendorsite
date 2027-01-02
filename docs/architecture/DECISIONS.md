# Approved Architectural Decisions

Decisions are never changed silently. A change is added as a new entry.

## Approved 22 November 2026

1. **Cookies:** each portal uses host-only, HTTP-only, Secure cookies set by the
   API. Each session records which portal it was issued for, so a session cannot
   be reused on another portal. CORS uses an explicit origin allowlist.
2. **Portal builds:** one repository and shared components, with a separate Vite
   entry point per portal. The Agent portal deploys to agents.onvendorsite.com.
   The entry point is a convenience, not the security boundary.
3. **Distance:** stored internally in metres, converted to miles for pricing
   and display.
4. **Development database:** a local MongoDB replica set, so transactions can
   be tested.
5. **Project name:** OnVendorsite.
6. **Module style:** modern ES modules (import/export) in both client and server.

## Environment notes

- Node.js 26 (LTS) is the development version. Node 25 was replaced because its
  support has ended.
- OnVendorSite has its own Git repository (branch main). A separate repository
  exists on the Desktop folder above it and is unrelated to this project.
## Approved 22 November 2026 (Phase 3)

7. **Development database:** a separate MongoDB instance for OnVendorsite on
   port 27018 (replica set rs0), with data in C:\mongo-onvendorsite. The
   existing MongoDB service on port 27017 holds unrelated personal databases
   and is not touched. The OnVendorsite instance is started manually with
   mongod.exe and C:\mongo-onvendorsite\mongod.cfg. It is localhost-only and
   has no access control, so it is for development only. Access control is
   required before staging and production.
8. **Settings:** the server reads settings from environment variables, loaded
   from a git-ignored .env file using Node's --env-file option. Connection
   strings use 127.0.0.1, not localhost.
cat >> docs/architecture/DECISIONS.md << 'EOF'

## Approved 22 November 2026 (identity model)

9. **One role per account:** each account has exactly one role (customer,
   vendor, rider, agent, staff or admin). A person needing two roles uses two
   accounts with different emails. Linked accounts would need a new decision.
10. **Permissions:** staff and admin accounts hold a list of permission names.
    The valid names live in one code file. A roles collection is deferred until
    the Admin Dashboard needs reusable permission templates.
11. **Phase 3 scope:** only the users model now. Sessions, login attempts,
    verification codes and invitations are built in Phase 4 with the login logic.
12. **Automated tests:** Vitest, run against a separate database named
    onvendorsite_test on the port 27018 instance, so tests never touch
    development data.
    cat >> docs/architecture/DECISIONS.md << 'EOF'

## Approved 26 November 2026 (password storage and customer registration)

13. **Password hashing:** Argon2id using Node's built-in node:crypto (async
    version, so the server is not blocked), wrapped in our own small, tested
    module. Hashes are stored as PHC strings that record their own settings,
    so settings can be strengthened later and passwords re-hashed at next
    login. Settings: 64 MiB memory, 3 passes, 1 thread, confirmed by timing on
    the development computer (about 260 to 310 ms per hash). Re-check the Node
    documentation stability label for argon2 before deployment, and revisit
    memory settings against production hosting limits.
14. **Password rules:** minimum 10 and maximum 128 characters (counted after
    normalisation), no forced symbols or capital letters. Text is normalised
    (NFKC) before hashing. The minimum is applied when passwords are set, not
    when they are checked, so a later tightening never locks existing users out.
    A common-password check may be added later.
15. **Input validation:** Zod schemas validate every request body. Request
    objects are strict: unexpected fields (such as role or permissions) cause a
    rejection. Fields must be plain text, which blocks NoSQL injection objects.
16. **Neutral registration responses:** registering with an email or phone that
    already exists returns exactly the same status and body as a new
    registration, and creates no account. The password is always hashed first,
    so both paths take similar time (not yet measured). The real owner of a
    duplicate email gets a notice by email once email sending exists.
17. **Consent records:** each user stores termsAcceptedAt, privacyAcceptedAt and
    policyVersion. The version is the placeholder "draft-0" until legal text
    reviewed by a qualified Nigerian lawyer exists. It is not final legal text.
18. **Phone numbers:** Nigerian local numbers (0 followed by 10 digits) are
    converted to +234 form. Other numbers must start with + and a country code.
    Format checking does not prove ownership. Ownership is verified by SMS later.

## Approved 26 November 2026 (email verification)

19. **Verification codes:** 6-digit codes from a cryptographically secure
    generator, valid 15 minutes, 5 attempts per code (counted atomically, so
    parallel guesses cannot exceed the limit), resend cooldown 60 seconds, at
    most 5 codes per hour per account. Only the newest code for an account can
    be used. Codes are stored as HMAC-SHA256 with a server secret
    (CODE_HMAC_SECRET) and the user id, never in plain text. The attempt limit
    and short expiry are the real protection against guessing, because a
    6-digit code has only a million possibilities. All failures return the same
    generic response.
20. **Email delivery:** a provider adapter with a console adapter (development)
    and an in-memory adapter (tests). The server refuses to start in
    production until a real provider exists. A real provider is chosen later.
    Emails are plain text.
21. **Activation:** verifying the email activates a customer account for now.
    Phone verification is added when an SMS provider is chosen. The
    verification endpoints only work for customer accounts, so other roles
    can never skip their approval process.

## Approved 26 November 2026 (login and sessions)

22. **Session tokens:** opaque random 256-bit tokens, stored only as SHA-256
    hashes, with no JWTs. Every request checks the session and the user's
    current status and role, so suspension, role changes and revocation take
    effect on the very next request.
23. **Cookies and rotation:** a 15-minute access token and a refresh token, each
    in its own HttpOnly, host-only, SameSite=Lax cookie (Secure in production).
    Cookie names include the portal so portals do not overwrite each other. The
    access cookie path is /api/v1 and the refresh cookie path is /api/v1/auth.
    Every refresh rotates both tokens.
24. **Reuse detection:** the last 10 retired refresh tokens are remembered. Reuse
    of a retired token revokes the whole session, except the most recent retired
    token within 10 seconds, which gets a 409 retry answer and revokes nothing
    (two tabs refreshing at once). Tokens older than 10 retirements are rejected
    without revoking. A stolen token used inside the 10-second window is not
    detected. This is an accepted trade-off.
25. **CSRF and Origin:** every login, refresh, logout and authenticated request
    needs an allowed Origin header. State-changing authenticated requests also
    need X-CSRF-Token. The token is derived from the session id using HMAC with
    the server secret and is not stored, and it is returned at login and by
    GET /auth/session. Login, refresh and logout rely on the Origin allowlist
    only, so an expired access token cannot lock a reloaded page out.
26. **Portal binding:** each session records its portal, and each portal serves
    one role (storefront customer, vendor vendor, admin admin, staff staff,
    agent agent, rider rider). The portal comes from the Origin header. In
    development all portals share http://localhost:5173, so the client names the
    portal in an X-Portal header. Production refuses an origin shared by two
    portals. The server-side role check on every request remains the real
    boundary.
27. **Login behaviour:** unknown email, wrong password, wrong portal and inactive
    account all return the same generic 401. A dummy hash is verified for
    unknown emails so timing does not reveal them. A correct password on an
    unverified customer account is told to verify. Old password hashes are
    upgraded at login. Logout and logout-all exist. Login must not be used for
    real accounts until the failed-login delay (Step 5) exists, and no admin or
    staff accounts may be created until MFA exists.
28. **Lifetimes (idle / absolute):** customer 14 days / 60 days; vendor, rider and
    agent 7 / 30 days; staff 1 / 7 days; admin 30 minutes / 12 hours. The access
    token lasts 15 minutes and never outlives the session.

## Approved 27 November 2026 (failed-login delay and rate limits)

29. **Delay schedule:** failures 1 and 2 have no wait. Failure 3 waits 15
    seconds, and each further consecutive failure adds 15 seconds (failure 10
    waits 120). The maximum wait is configurable (LOGIN_MAX_DELAY_SECONDS,
    default 900). A successful login resets the counter. Failures are also
    forgotten after 24 hours without a failed attempt.
30. **Counting:** each attempt is counted in one atomic database step before
    the password is checked, so a burst of parallel guesses cannot exceed the
    lock. Attempts made while locked are refused without checking the password
    and without extending the lock. The same login attempts are refused
    identically for unknown and known emails.
31. **One counter per account:** shared by all six portals and keyed by a keyed
    hash of the email, never the email itself. A correct password on the wrong
    portal counts as a failure. A correct password on an unverified customer
    clears the counter. Unknown emails get counters too, bounded by IP limits
    and automatic expiry.
32. **IP rate limits:** fixed windows stored in MongoDB, with IP addresses
    stored only as keyed hashes. Starting limits per IP (guesses to be tuned
    with real traffic, configurable by environment): login 60 per 15 minutes,
    registration 20 per hour, verify email 30 per 15 minutes, resend
    verification 10 per hour. A fixed window allows up to twice the limit
    across a window boundary. TRUST_PROXY (number of proxy hops) is required in
    production, otherwise every user would share one IP.
33. **Failed-login alert:** after 5 consecutive failures on a real account that
    is not suspended, the owner receives an email, at most once an hour. It is
    sent in the background so response time does not reveal the account. A full
    audit trail waits for the audit module.
34. **Responses:** a locked or rate-limited request gets 429 with a Retry-After
    header and retryAfterSeconds in the body. The failure that triggers a lock
    returns the generic 401 plus the wait time. There is no CAPTCHA.
35. **Accepted trade-off:** anyone who knows an email can lock that account for
    up to the maximum wait by failing deliberately. Password reset is the next
    step and must stay available during a lock, with its own separate limits.
    
## Approved 27 November 2026 (password reset)

36. **Reset codes:** 8-digit codes from a cryptographically secure generator,
    valid 15 minutes, 5 attempts per code (counted atomically), resend
    cooldown 60 seconds, at most 5 codes per hour per account, only the newest
    code works. Stored as HMAC-SHA256 with the server secret, the user id and the
    purpose, in the same collection as verification codes with the purpose
    password_reset. Eight digits instead of six because a reset code unlocks an
    account.
37. **What a reset does:** sets the new password, revokes every session of the
    account on every portal (reason password_reset), clears any failed-login
    lock, and emails the owner a "password changed" notice, all in one database
    transaction apart from the email. It does not log the person in and never
    disables or skips MFA once MFA exists.
38. **Who can reset:** only accounts with status active. Suspended, deactivated
    and unverified accounts get nothing. Reset is never a second way to
    activate an account. All cases return the same neutral response.
39. **Endpoints and limits:** POST /api/v1/auth/forgot-password and
    /reset-password. Both work during a login lock, because they do not touch
    the login counter. Per-IP starting limits (guesses, configurable):
    forgot-password 10 per hour, reset-password 20 per 15 minutes. The new
    password follows the registration rules. Reuse of the old password is not
    blocked yet.
40. **Known limits:** response time can still hint that an email has an account,
    because only existing accounts trigger an email (fix with a background job
    queue before launch). Email is the only recovery path, so a person who loses
    their email cannot recover alone (support-assisted recovery belongs to the
    Staff phase). Anyone controlling an inbox can reset that account, which is
    why MFA matters for staff and admin accounts.

## Approved 28 November 2026 (permission checks, security headers, CORS)

41. **Permission checks:** requireRole and requirePermission middleware run
    after requireAuth. Permissions are checked against the user's stored
    permissions list, with no automatic bypass for admins. Admins receive the
    full list when created, so a permission can still be removed from one
    person. A failed check returns the same generic 403 FORBIDDEN and never says
    which role or permission was missing. Ownership checks stay inside each
    module because they depend on the data.
42. **Security headers:** the helmet package, configured for a JSON-only API:
    Content-Security-Policy default-src none with frame-ancestors none,
    nosniff, no referrer, Cross-Origin-Resource-Policy same-site, and HSTS
    only in production. The Content-Security-Policy for the React portals
    belongs to Phase 17.
43. **CORS:** the cors package with an explicit allowlist built from the six
    portal origins. Credentials are allowed. Methods are GET and POST. Allowed
    headers are Content-Type, X-CSRF-Token and X-Portal, and Retry-After is
    exposed so portals can show the lock countdown. There is no wildcard, and a
    disallowed origin gets no CORS headers. CORS is a browser convenience, not
    the security boundary. The Origin allowlist, CSRF token and role checks
    remain the real protection.
44. **Deferred to deployment:** HTTPS redirects and the real trust proxy
    behaviour. 

## Approved 28 November 2026 (MFA with authenticator apps)

45. **Library and roles:** otplib v13 for TOTP, with its exports checked against
    the installed package. MFA is mandatory for admin and staff and optional
    for customers, vendors, riders and agents. Agents may become mandatory
    later.
46. **Half-open sessions:** after the password is correct, an account that needs
    MFA gets a session marked mfa_pending. It works only on the MFA endpoints,
    expires 10 minutes after creation, and normal routes refuse it. Admin and
    staff without MFA get the same session limited to enrollment. Existing
    cookies, rotation, CSRF and portal checks are reused.
47. **Secrets at rest:** the TOTP secret is encrypted with AES-256-GCM using a
    separate key, MFA_ENCRYPTION_KEY (32 random bytes), never the same as
    CODE_HMAC_SECRET. Managed key storage and rotation are deployment tasks.
48. **Guessing limits:** a per-account failure counter reuses the login delay
    schedule under a separate namespace, reset on success. A pending session
    dies after 5 wrong codes. An accepted time step is stored so a code cannot
    be used twice. Tolerance is one step either side (30 seconds).
49. **Recovery codes:** ten single-use codes shown once at enrollment, stored as
    hashes. Using one logs the person in and emails the owner a notice.
    Regeneration needs the password and a current code.
50. **Turning off and lost devices:** optional users can disable MFA with their
    password and a current code. Admin and staff cannot disable their own MFA.
    A lost device with no recovery codes is reset by a server-side command (built
    with the first-admin command). A reset permission can come with the Admin
    phase.
51. **Endpoints and accessibility:** POST /api/v1/auth/mfa/setup, enable, verify,
    recovery, disable and regenerate-recovery-codes. Setup returns the
    otpauth link and the secret as plain text, so blind users can type it
    into an authenticator app. The server draws no QR image.
52. **Hard rule:** no admin or staff account may be created until MFA works and
    is tested. The first-admin command and invitations wait for Step 9. 

## Approved 29 November 2026 (MFA endpoints)

53. **Recovery codes:** 16 characters from a 31-character alphabet without
    look-alike letters (about 79 bits), shown as four groups of four. Ten are
    issued, stored only as HMAC-SHA256 hashes keyed with the server secret and
    the user id, and each works once. Using one emails the owner a notice with
    the number left. Regenerating replaces all of them.
54. **Code checking and sessions:** every code or password-plus-code check is
    counted on the account counter before it is checked, and on the session
    counter for pending sessions. An accepted time step is claimed in one atomic
    database update, so a code cannot be used twice, even in parallel. Turning
    MFA on or off revokes the account's other sessions. Enabling MFA on a
    pending session completes it. Disable and regenerate need a complete session,
    the password and a current code.    

## Approved 29 November 2026 (invitations, first admin, MFA reset)

55. **Who gets in by invitation:** admin, staff and agent accounts exist only by
    invitation. The first administrator comes from a server command that creates
    an invitation, not an account, and prints the one-time link in the terminal.
    It refuses to run if an active admin exists. Whoever can run commands on the
    server controls it, which is its security model.
56. **Invitation records:** the token is 256 random bits stored only as a SHA-256
    hash. The emailed link carries it in the URL fragment (after the #), so it
    never reaches server logs or referrer headers. One live invitation per email
    (a new one revokes the old). Valid 48 hours for admins and 7 days for staff
    and agents. An email that already has an account cannot be invited.
57. **Accepting:** POST /api/v1/invitations/accept (the invitations area is added
    to the blueprint's API list) takes the token, a new password, its
    confirmation and consent. It creates an active account with a verified email
    in one transaction. Staff and admin then log in and are forced into MFA
    enrolment by the pending-session rule. Every bad token gets one generic
    answer. Per-IP limit 20 per 15 minutes (a guess, configurable).
58. **Permissions and escalation:** new permissions staff.invite, agents.invite,
    admins.invite, invitations.view and invitations.revoke. A person can only
    grant permissions they hold. Inviting an admin needs the admin role, the
    admins.invite permission and a current authenticator code, so a stolen
    session alone cannot create an administrator. Agents cannot hold
    permissions.
59. **Endpoints:** POST /api/v1/invitations, GET /api/v1/invitations and POST
    /api/v1/invitations/:id/revoke. Responses never contain the token or the
    link.
60. **MFA reset command:** clears the account's MFA, revokes every session,
    clears the MFA failure counter and emails the owner. It never changes the
    password. It needs the email typed twice (--email and --confirm). The next
    login forces enrolment again.
61. **Known limits:** there is no audit log yet, so both commands print an audit
    line to the terminal. The /accept-invitation page does not exist until the
    React portals are built, so the full flow is tested only through the API.
    Invitation management has no per-IP limit yet. The command-line wrappers are
    tested by hand only.
62. **Command structure:** the first-admin and MFA-reset logic lives in services
    covered by automated tests. The command files only read arguments, call the
    service and print the result.  
63. **First-admin acceptance (found by hand testing on 29 November 2026):**
    accepting an invitation made by the server command is refused if an active
    administrator already exists, and retires every other live first-admin
    invitation, in the same transaction that creates the account. Before this
    fix, two leftover first-admin invitations could each have created an
    administrator, because the check ran only when an invitation was created.

## Approved 30 November 2026 (Phase 5: Customer Storefront)

64. **Phase 5 scope:** the shell, the design system, the About Us, legal and home
    pages, and every account screen the server already supports (register,
    verify email, log in with the MFA step, log out, forgot and reset password, a
    basic account page). Browsing, vendor search, cart and checkout wait for
    Phases 7 to 9, when the catalog exists. No screen is built against data that
    does not exist.
65. **Routing and dev server:** react-router v8 in declarative mode (the package
    is react-router, because v8 removed react-router-dom). The storefront entry
    is renamed from storefront.html to index.html so the dev server can serve
    real URLs like /login. agent.html stays a placeholder until Phase 11. The dev
    server is fixed to port 5173 with strictPort, so it can never move to a port
    the API's CORS allowlist does not know. This amends the file naming in
    decision 2, not its meaning.
66. **API client:** fetch with credentials included, the X-Portal header, an
    in-memory CSRF token re-read from GET /auth/session at page load, one retry on
    409 REFRESH_RETRY, and a countdown from Retry-After. Tokens stay in HttpOnly
    cookies that JavaScript cannot read. The first real-browser test of the CORS
    and cookie design happens here.
67. **Accessibility rules for every screen:** landmarks and a skip link, one h1
    per page, focus moved to the new h1 after a route change (not on first load),
    document title per page, an error summary with links plus inline errors tied
    to fields, correct autocomplete values, paste allowed in password fields,
    touch targets of at least 24 px (44 px used), visible focus not hidden by
    other content, no CAPTCHA or puzzle at login, and the lock countdown as text
    announced politely at intervals.
68. **Testing, content and brand:** Vitest with React Testing Library and jsdom.
    axe-core is run directly, with the color-contrast rule off in jsdom (jsdom has
    no layout), so contrast is checked in a real browser. Automated checks are
    not enough: each screen also gets a keyboard-only pass and a screen reader
    pass (NVDA, with Narrator as a fallback). The About Us text lives in a content
    file until admins can edit it. Terms and Privacy are marked draft, with no
    invented company details. A neutral palette and a text wordmark are used until
    brand colours and a logo are supplied, and colours live in one tokens file.

## Approved 1 December 2026 (sub-step 3: API client and auth context)

69. **API client and address:** one fetch wrapper that sends cookies, JSON, the
    X-Portal header and an in-memory CSRF token on non-GET requests. It never
    throws for HTTP errors and returns { ok, status, data } or { ok: false,
    status, error }. Network failure and a 15-second timeout return the codes
    NETWORK and TIMEOUT. The CSRF token is read from login, session and refresh
    responses and kept in memory only. Nothing is stored in localStorage or
    sessionStorage. The API address comes from VITE_API_URL: in development it
    defaults to http://localhost:4000, and a production build fails if it is
    missing, must be an https origin, and the production address is not
    confirmed.
70. **Staying signed in:** an authenticated call that gets 401 triggers one
    POST /auth/refresh and then one retry of the original call. Calls failing at
    the same moment share one refresh. A 409 REFRESH_RETRY from the refresh
    waits briefly and retries the original once without signing out. A refresh
    that fails with 401 signs the person out. A refresh that fails for another
    reason (network, lock) does not. Login, register, verify and reset calls skip
    the refresh. A 429 returns retryAfterSeconds from the body, or from the
    Retry-After header.
71. **Auth context:** a provider holding status (loading, signedOut, pendingMfa,
    signedIn), the user, the MFA details and a connectionProblem flag, with
    applySession and logout. It asks GET /auth/session when the page loads.
    Mocked tests cannot prove that the real browser, the cookies and the CORS
    headers agree, so a by-hand check in a real browser is required. Anonymous
    visitors cost one extra refresh request on page load, which is accepted. 

72. **Development server restarts:** the API's dev script watches only ./src
    (node --watch-path=./src). Plain --watch also watched node_modules, so the
    first real request that loaded a library for the first time (iconv-lite, which
    reads request bodies) made the server restart in the middle of that request.
    The browser saw a reset connection ("Failed to fetch"). Editing server/.env
    no longer restarts the server, so after changing .env stop the API and start
    it again. This affects development only: production uses npm start, which has
    no watcher.     

## Approved 2 December 2026 (sub-step 4: register and verify email)

73. **Register and verify screens:** routes /register, /verify-email, /terms and
    /privacy. The register form asks for first name, last name, email, phone,
    password, password confirmation and two checkboxes (Terms, Privacy). The
    browser checks the obvious things first for quick feedback, and the server stays
    the authority: its field errors are placed on the matching inputs and any
    unmatched ones go in the error summary, which takes focus when the person
    presses submit. One "Show password" checkbox reveals both password fields, and
    paste stays allowed everywhere. After submitting, the screen shows the neutral
    message from decision 16 and moves to /verify-email, carrying the email in the
    router's in-memory state and not in the web address (a refresh asks for it
    again). The verify screen takes the email and the 6-digit code (numeric
    keyboard, one-time-code autofill), offers "Send a new code" with a 60-second
    countdown announced politely, and shows the server's wait time on a 429. On
    success it links to log in, which does not exist until sub-step 5.
74. **Draft legal pages:** /terms and /privacy exist now because the register form
    links to them. Both say plainly that they are drafts and not final legal text,
    contain no company details and make no legal promises. The policy version
    draft-0 recorded at registration marks the placeholder.
75. **Company and legal content (owner's note, 2 December 2026):** the owner will
    supply the company information, the policy and the terms and conditions at a
    suitable time. Nothing is invented in the meantime. The final legal text should
    be reviewed by a qualified Nigerian lawyer before it is treated as final. The
    approved About Us text is used as written. Content lives in content files until
    admins can edit it (Admin phase). Data inventory for the lawyer: sessions store
    the IP address and a browser description until 30 days after a session could
    last no longer; rate limits and login counters store only keyed hashes of IP
    addresses and emails; registration stores consent times and the policy version.

## Approved 3 December 2026 (sub-step 5: log in, MFA step, log out, account page)

76. **Sign-in state in the storefront:** App wraps everything in the auth provider
    (it accepts an api prop so tests can supply a fake). The header shows "Log in"
    and "Create account" when signed out or in the middle of the MFA step, "Account"
    and a "Log out" button when signed in, and neither while the first session check
    is running. Logging out signs out and returns home. Register and login
    redirect signed-in people to /account, and a half-open (MFA pending) session is
    sent to /login/verify. These route guards are a convenience only: the server
    checks every request again.
77. **Returning to where the person came from:** a guarded page passes its path and
    query in the router's state. After login the person goes back there only if the
    path is inside the site: it starts with a single /, has no backslash or control
    characters, is at most 300 characters and is not a sign-in page. Anything else
    goes to /account, so a crafted address cannot send someone to another site.
78. **Login, MFA step and account page:** the login screen shows the server's
    generic wrong-password message, a lock countdown announced politely at
    intervals with the button unavailable until it ends, and a link to the verify
    screen when the email is not verified. The second step (/login/verify) takes a
    6-digit code or a recovery code, and if the server ends the session (five wrong
    codes or ten minutes) it says so and links back to login. The account page
    shows name, email and whether two-step verification is on, with "Log out" and
    "Log out of all devices". No phone number is shown (the session response does
    not carry it). There is no forgot-password link until sub-step 6 builds that
    screen.
79. **Sub-step 5b:** customers' optional two-step verification setup (secret shown as
    text, recovery codes, turning it off) is its own later sub-step. 
80. **Logging out from a guarded page:** the auth provider records when a person chose
    to log out (signedOutOnPurpose). While it is set, RequireSignedIn renders nothing
    instead of redirecting to /login, so the person ends on the home page and not on
    the login page. The flag is cleared when the guarded page unmounts. A session that
    the server ended, or a visit to a guarded page while signed out, still redirects

    ## Approved 5 December 2026 (sub-step 6: forgot and reset password)

81. **Forgot and reset screens:** /forgot-password takes an email and always moves to
    /reset-password with the same neutral notice, whether or not the account exists
    (decision 16 and 36). The email travels in the router's memory, not in the address.
    A "Forgot your password?" link is added to the login page. Both routes are wrapped
    in RedirectIfSignedIn, so a signed-in person goes to /account and a half-open
    session goes to /login/verify.
82. **Reset screen:** email, an 8-digit code (spaces removed before sending), a new
    password with the registration rules, one "Show passwords" checkbox and paste
    allowed. "Send a new code" asks /auth/forgot-password again, starts a 60-second
    countdown announced politely (or the wait the server asks for on a 429) and uses
    neutral wording, because the server answers the same whether or not a code was
    sent.
83. **After a reset:** the screen says the password was changed and that every device
    was logged out, and links to log in. It never logs the person in, as the server
    decided. The screens work while the account is locked, because the server's reset
    limits are separate from the login lock (decision 35).

    ## Approved 6 December 2026 (About Us and the home page)

84. **About Us page:** /about, reachable without logging in, linked as "About Us" from the
    main navigation (not the footer, so the footer's Legal navigation stays purely
    legal). The approved text from Part 24 of the blueprint is used exactly as supplied,
    stored in client/src/content/about-content.js so admins can edit it later without
    code (Admin phase). Headings in the approved order: one h1, h2 for Our Mission, Our
    Vision, What We Do, Our Values and Our Commitment, h3 for the five audiences, and
    the six values as a definition list. It links to the Terms and Privacy pages. It
    contains no contact details, address or registration numbers, because none have
    been supplied.
85. **Open question for the owner:** the approved About Us text describes the finished
    marketplace (secure payments, an organised delivery network, a verification
    network), and most of that is not built yet. The text is used as approved. Whether
    to add a short note that the marketplace is still being built is the owner's
    decision.
86. **Home page:** a short honest welcome that says nothing can be bought yet, with a
    link to About Us and, for signed-out visitors only, a link to create an account.

## Approved 7 December 2026 (sub-step 5b: customer two-step verification)

87. **Security page:** /account/security, for signed-in people only, linked from the account
    page ("Manage two-step verification"). It reads whether two-step verification is on from
    the session and re-reads the session after every change, so the account page is right
    at once.
88. **Turning it on:** three steps. (1) A button asks the server for a key. (2) The page
    shows the key as plain text in groups of four, an authenticator setup link, and a field
    for the 6-digit code. Typing the key is the path tested with Google Authenticator and
    the one a blind person would use. There is no QR code: the server draws none, and
    drawing one in the browser would need a new library (open item). (3) After a correct
    code the 10 recovery codes are shown once, in page memory only, with a Copy button that
    explains itself if copying fails. The person must tick "I have saved my recovery codes"
    before continuing. The key is discarded after turning on or cancelling.
89. **Side effects said out loud:** before turning it on, the page says every other device
    is logged out. Before turning it off, the same. Because the server accepts each code
    once, the page tells people to wait for a fresh code after using one.
90. **Turning off and new recovery codes:** each is its own small form needing the password
    and a current code, as the server requires. A wrong password or code gets one generic
    message, and a wait from the server is shown as a countdown with the button held.
91. **Unique summary headings:** ErrorSummary uses a generated id for its heading, because
    more than one form with a summary can be on a page.

## 8 December 2026 (name and logo on hold)

92. **Name and logo on hold:** the owner was told that "V-City" is already trademarked, so the
    rename to V-City Mall and the VCT monogram logo are cancelled until further notice. The
    marketplace stays OnVendorsite everywhere, and no logo is added. Nothing else in the code
    depends on the name. A trademark search for "OnVendorsite" is recommended before any domain
    is bought or any branding is made.

## Approved 17 December 2026 (Phase 6: vendor registration and verification)

93. **Scope and flow:** a vendor first creates an account (role vendor, email verified), then
    fills in an application in sections, saved as a draft at any time, then submits. The
    account cannot sell until the application is approved (Phase 7 enforces that). The
    application holds what Part 7.2 of the blueprint lists: personal details, business
    details, bank details, two guarantors and the documents. Status path: draft, submitted,
    automated checks, awaiting assignment, assigned, agent report, then approved, changes
    requested or rejected, every step recorded in an append-only history. Reapplying after a
    rejection is allowed, and staff see the earlier history. Not in this phase: ID or CAC
    lookup services, bank account verification (Phase 10), virus scanning of uploads (an open
    risk) and the reviewer screens (Phases 11, 14 and 15).
94. **Documents:** private, never public links. Only our API serves them, after a permission
    check, and every view is audited. Each file is encrypted before it is stored, with
    DOCUMENT_ENCRYPTION_KEY (AES-256-GCM, a random value per file, the storage key bound in as
    authenticated data). A storage adapter starts with an encrypted local folder
    (server/storage/documents, ignored by Git). The real provider is chosen at deployment
    (Cloudinary, named in the blueprint, is to be checked for private delivery and prices).
    Accepted: JPEG, PNG and PDF, checked by content and not by name, at most 8 MB each and 12
    files per application (starting values). HEIC photos are not accepted at first. There is
    no key rotation yet (open item).
95. **Sensitive fields:** the bank account number, the ID number and each guarantor's phone
    and address are encrypted in the database with DATA_ENCRYPTION_KEY, each bound to its
    record and field. Reviewers see them masked. The full value needs permission and is
    audited.
96. **Audit log:** an append-only collection recording who did what, when and to which
    record, with a few small details. Our code refuses every update and delete (the raw
    database driver bypasses this, so database-level protection comes with production access
    control). IP addresses are stored only as keyed hashes. Detail names that look sensitive
    are refused. If an audit record cannot be written, the sensitive action it describes does
    not happen.
97. **Automated checks:** all required fields and files present, each file's real type and
    size, the ID not expired, and the two guarantors different from each other and from the
    applicant. No automatic reading of ID cards and no lookups in government databases.
98. **Review workflow (server only in this phase):** staff assign an agent, the agent submits
    a report, staff or an admin decide. Agents see only cases assigned to them and approve
    nothing. New permissions: applications.view and applications.assign. The existing
    vendors.approve covers the decision. Tested through the API and small helper scripts.
99. **Retention and consent:** how long documents of rejected or withdrawn applications are
    kept is a setting with no default deletion until a lawyer decides (Nigeria Data
    Protection Act), an open item. The consent and vendor agreement texts are drafts marked
    not final legal text.
100. **Vendor portal:** a second Vite entry on port 5174, with its own origin in
    ORIGINS_VENDOR, sharing our components and API client. Account screens that both portals
    need are extracted, not copied. Built in 6.5.
101. **Build order and categories:** 6.1 foundations (6.1a keys, field encryption and audit
    log; 6.1b private storage and vendor categories), 6.2 vendor accounts and drafts, 6.3
    document upload, checks and submitting, 6.4 review workflow API, 6.5 vendor portal screens,
    6.6 by-hand check and an NVDA pass. Fourteen categories are seeded from the blueprint's
    examples. "Other configurable categories" in the blueprint means categories are editable,
    not a category of its own. Admin editing comes in the Admin phase.## Approved 18 December 2026 (6.2: vendor accounts and application drafts)

102. **Vendor accounts (amends decision 21):** POST /api/v1/vendor/register is public and takes
    the same fields as customer registration, with the same neutral answer for duplicates and
    its own rate-limit counter (same limits). It creates an account with role vendor, pending
    verification. Email verification now activates customers and vendors only
    (SELF_REGISTERED_ROLES), and never admin, staff or agent accounts, which arrive only by
    invitation. Riders join the list in Phase 12 by a new decision. Login's "please verify your
    email" message follows the same list. A verified vendor can log in at the vendor portal but
    cannot sell until the application is approved (Phase 7 enforces that).
103. **One live application:** a vendor has at most one live application (a unique partial index
    on a live flag set from the status). Statuses: draft, awaiting_assignment, assigned,
    report_received, changes_requested, approved, rejected, withdrawn. The application can be
    edited only in draft and changes_requested. Live means any status except rejected and
    withdrawn. After a rejection or withdrawal a new application can start, linked to the earlier
    one (previousApplicationId). Approved blocks a new one. The application is always found
    through the signed-in vendor's own id and never through an id in the request, so there are
    no application ids in the vendor URLs.
104. **Sections and saving:** personal, business, bank and guarantors are saved separately with
    strict validation (unknown fields refused). Drafts may be partial, and completeness is
    checked at submit (6.3). Saving a section replaces its non-sensitive fields with exactly what
    was sent (an omitted field is cleared) and leaves a sensitive field unchanged unless it is
    typed again. Two sections never overwrite each other. Saving the same section from two
    browser tabs means the last save wins.
105. **Sensitive fields:** the ID number, the bank account number and each guarantor's phone and
    address are encrypted with DATA_ENCRYPTION_KEY, bound to the application and field. The API
    never returns them: it returns whether each is provided and, for the ID number, the bank
    account number and the guarantor phones, the last four characters (only when the value is
    long enough). Addresses show only that they are provided. The applicant's own phone, home
    address and business address are stored as plain text.
106. **Formats checked:** a bank account number is exactly 10 digits (believed to be the standard
    Nigerian format, to be confirmed with Paystack in Phase 10); GPS coordinates are range-checked
    only; the CAC number, TIN and ID number are checked for length and allowed characters only,
    because their exact formats are not known here; ID types are national_id, voters_card,
    drivers_licence and international_passport, and business registration types are
    business_name, limited_company, partnership, incorporated_trustees and other (both lists are
    assumptions that can be changed); the bank name is free text until Phase 10, when Paystack's
    bank list is used.
107. **Audit and transactions:** a new draft and its audit record are written in one database
    transaction, so if the audit record fails the draft is not created. recordAudit gains an
    optional database session. Saving a section is not audited, because the applicant is editing
    their own draft. Submitting, viewing documents and decisions are audited in later steps.
108. **Public categories:** GET /api/v1/public/categories returns only active categories, sorted
    by sortOrder, with no sign-in, and may be cached for five minutes.

109. **Details of saving (6.2b):** a blank value ("" or null) counts as not sent, and a section's
    fields are checked strictly after blanks are removed (unknown fields refused). The guarantors
    section takes first and second, each optional, and an omitted guarantor clears its name and
    leaves its protected values. A protected value (ID number, bank account number, guarantor
    phone and address) can be replaced but not removed from a draft (open item). Each section is
    saved with a single atomic database update that only touches that section's fields, and only
    while the application is draft or changes_requested. The category must be active. Dates are
    YYYY-MM-DD, real, and between 2000 and 2100 (expiry is checked at submit, in 6.3). Saving
    application fields has no per-address rate limit yet (open item). recordAudit takes an
    optional database session.

## Approved 20 December 2026 (6.3: documents, checks and submitting)

110. **Documents:** five kinds. passport_photo (1 file, JPEG or PNG), cv (1 file, PDF only),
    government_id (up to 2 files, front and back, JPEG, PNG or PDF), cac_certificate (1 file,
    JPEG, PNG or PDF) and business_photo (1 to 5 files, JPEG or PNG). At most 8 MiB per file and
    10 files in all. Word CVs and HEIC phone photos are not accepted, and the screen will say so.
111. **Upload method:** the raw file as the request body, with content type
    application/octet-stream and the kind in the address, one file per request. There is no
    multipart library. Sign-in, the security token, the vendor role and the check that the
    application is still editable all run BEFORE the body is read, and the size limit is
    enforced by the body parser (413 PAYLOAD_TOO_LARGE).
112. **Trusting a file:** the claimed type and any file name are ignored. The first bytes must
    match a real JPEG, PNG or PDF (at least 64 bytes), and that format must be allowed for the
    kind. No file name is stored at all. Only the first bytes are checked: files are not parsed,
    repaired or scanned, and are never opened or run by the server. Virus scanning is an open
    risk. Reviewers will receive files later with a download header and a safe type.
113. **Storing:** the encrypted file is written to the vault first. Then one database transaction
    checks the application is still editable, takes a slot, writes the document record and the
    audit record. Slots (unique per application) enforce the file counts and replacement
    atomically: single-file kinds use the kind name, multi-file kinds use kind:1, kind:2 and so
    on. If the transaction fails the new file is deleted from the vault. Replaced and removed
    files are deleted from the vault after the commit. If a vault delete fails, an encrypted
    orphan file is left and logged (a cleanup job is an open item). Document ids appear in the
    remove address, always checked against the signed-in vendor's own application (a
    refinement of decision 103).
114. **Limits per address:** document upload and removal 30 per 15 minutes, saving application
    sections 120 per 15 minutes, both guesses and configurable (RATE_LIMIT_DOCUMENT_UPLOAD_MAX,
    RATE_LIMIT_APPLICATION_SAVE_MAX). This closes the open item in decision 109.
115. **Owner's answers:** an ID counts as expired only if its date is before today (UTC), and a
    reviewer judges the rest. An applicant can withdraw until an agent is assigned.
116. **Checks, submitting and history (6.3b, approved in outline):** on demand and at submit,
    check that every required field and file is present (the whole personal, business and bank
    sections, both guarantors in full, the GPS point and one of each required document, with
    the TIN optional), the ID has not expired, the two guarantors differ from each other and
    from the applicant by phone and name, no single file is used for two documents (compared
    by the keyed hash) and the category is still active. No automatic reading of ID cards.
    Submitting is one atomic change to awaiting_assignment with a history line and an audit
    record, and sends a receipt email. Applicants see a list of their documents and never
    open them. Every status change adds to a history that is never overwritten.

117. **Details of uploading (6.3a):** the route order is rate limit, sign-in with the security token
    and vendor role, a known document kind, the application loaded and checked as editable, the
    body read (415 unless the content type is application/octet-stream, 413 above 8 MiB), then the
    service. Inside the database transaction the application is checked again with a real write,
    so a submit happening at the same moment conflicts with the upload and one of them retries.
    The newest upload goes into the first free slot. Any kind of document can be removed (the
    required ones are checked at submit). The list shows the documents of the live application,
    or else of the most recent one, so a new draft starts empty. Documents are listed by kind,
    size and upload time only: there is no way for an applicant to open one.

118. **Automated checks (6.3b):** GET /api/v1/vendor/application/checks answers { ready, problems }
    for the vendor's current application, whatever its status, and changes nothing. Each problem
    has a code, section, field and a plain message that never repeats a stored value. Rules: every
    field of the personal, business and bank sections and of both guarantors is present (the TIN
    is optional, the GPS point is needed, an unreadable protected value counts as missing); the ID
    is not expired (expired only if its date is before today, UTC); the two guarantors differ by
    name and by phone number, and neither matches the applicant's account name or phone; one of
    each required document is uploaded; no single file is used for two documents (compared by the
    keyed hash); and the chosen category is still active. Names are compared with case, spaces and
    accents folded, and phones as normalised numbers, so a different spelling or a second phone
    number gets past: a reviewer judges the rest. The same checks run again inside the submit
    transaction. ID cards are not read and nothing is looked up in government records.

119. **Submitting:** POST /api/v1/vendor/application/submit. In one transaction the application (draft
    or changes_requested) is reloaded with its protected values, the checks of decision 118 run on the
    documents and account read inside the transaction, and if anything is missing the answer is 422
    APPLICATION_INCOMPLETE with the problems and nothing changes. Otherwise one atomic update moves it
    to awaiting_assignment, appends to the history and records the audit entry, together. A save,
    upload or second submit at the same moment conflicts, and one of them is retried or refused. After
    the commit a receipt email is sent, and a failed email is logged and never fails the submit.
120. **Withdrawing:** POST /api/v1/vendor/application/withdraw, allowed in draft, changes_requested and
    awaiting_assignment, that is until an agent is assigned (the owner's answer). The status becomes
    withdrawn and the live flag is cleared, so the vendor can start a new application linked to this
    one. The application and its documents stay (decision 99: no default deletion). A confirmation
    email is sent.
121. **History:** every status change from submitting onwards appends { from, to, at, byId, byRole } to
    the application's history with $push and never overwrites it. Creating the draft is in the audit
    log, not the history. The applicant sees GET /api/v1/vendor/application/history with from, to and
    at only. Direct database writes bypass this, the same limit as the audit log.
122. **Vendor emails:** server/src/modules/vendors/vendor-notifications.js holds the receipt and the
    withdrawal emails. They contain only the first name, never a stored value. Submit and withdraw
    share the save rate limit (decision 114).

## Approved 22 December 2026 (6.4: the review workflow, API only)

123. **Reviewer access:** new permissions applications.view, applications.assign and
    applications.reveal. The existing vendors.approve covers the final decision. There is no admin
    bypass (decision 41): an admin needs the permission too. Staff and admin can list applications
    (filtered by status, paged) and open one, with protected values masked exactly as the applicant
    sees them. This is API only: the screens belong to Phases 11 (agent), 14 (staff) and 15 (admin).
124. **Assigning:** POST .../assign picks an active agent. It works from awaiting_assignment, and
    reassigning is allowed while the status is still assigned. It records the history and the audit
    entry, emails the agent, and emails the vendor a short note that the application is being
    reviewed, naming no one.
125. **The agent's side:** an agent sees only applications assigned to them, and anything else is
    answered as not found, never as forbidden. POST .../report takes a recommendation (approve,
    request changes or reject), a checklist (guarantors contacted, documents reviewed, business
    visited, products inspected) and notes of up to 2,000 characters, and moves the application to
    report_received. A report cannot be edited once sent. The notes go to reviewers only and never to
    the applicant. Agents cannot approve anything. Inspection evidence uploaded by agents is left to
    Phase 11, with the agent screens.
126. **The decision:** POST .../decision needs vendors.approve and works from report_received (approve,
    request changes or reject). Staff may also reject straight from awaiting_assignment, for an
    obvious fake, with a message and an audit entry. Request changes and reject need a message to
    the applicant of up to 1,000 characters, which is saved, shown to the applicant and emailed.
    A rejection clears the live flag so the vendor can reapply. Approval is recorded and emailed but
    does not yet let the vendor sell: Phase 7 creates the real vendor profile.
127. **Documents and revealing values:** a reviewer, or the assigned agent, can download a document.
    The audit record is written first, and if it fails no file is sent. The file goes out as a
    download with a safe content type, nosniff and no caching, and is never rendered by our server.
    Revealing a full ID number, bank account number or guarantor phone or address needs
    applications.reveal (staff and admin only, never agents), a reason from a short fixed list, and
    is audited. Build order: 6.4a access and assigning, 6.4b the agent's side, 6.4c the decision,
    6.4d documents and revealing. Because staff accounts need two-step verification and agents arrive
    by invitation, this step is verified by automated tests only until the screens exist.

128. **Details of reviewing (6.4a):** the routes live under /api/v1/review and are used by both the staff
    and admin portals, because the permissions decide and not the portal. Reviewers see an application
    only once it has been submitted (submittedAt is set), so drafts and applications withdrawn before
    submitting stay private to the vendor, and anything else is answered as not found. The list is
    oldest-submitted first, 20 per page (at most 50), and loads no protected values. The detail shows
    protected values masked exactly as the applicant sees them, plus the applicant's account name, email
    and phone, the assigned agent, the document list (no download yet) and the history with who made each
    change. Viewing masked details is not audited, and documents and revealing values are (6.4d).
    GET /review/agents (applications.assign) lists active agents with their open cases. Assigning needs
    applications.assign, answers with a short summary only, writes its audit entry in the same
    transaction, and adds a history line only on the first assignment (a reassignment changes no status,
    so it is an audit entry only). The agent is emailed every time and the vendor only the first time.
    Permissions are stored on an account when it is created, so admin accounts made before this change
    do not hold the new ones (a fix-up command is an open item before production).

129. **The agent's side (6.4b):** routes under /api/v1/agent, for the role agent at the agent portal
    only. An agent sees an application only while it is assigned to them AND its status is assigned or
    report_received, so access ends when the decision is made or the case is reassigned. Anything else,
    including other agents' cases, drafts and unknown ids, is answered with the same not-found answer.
    The list is oldest-assigned first, paged like the reviewer list, and shows the applicant's name,
    the business name, city and state, and no protected values. The detail is the reviewer's view with
    less: the applicant's first name, last name and phone but no email, history lines with no actors, no
    assignment details, no earlier application id, and only the agent's own reports. Reports are kept in
    an array on the application, added to with $push and never overwritten, so earlier rounds survive a
    request for changes. Reports are never shown to the applicant. A report has a recommendation (approve,
    request_changes or reject), four yes-or-no checklist items (guarantors contacted, documents reviewed,
    business visited, products inspected) which are all required but need not be yes, and notes of up to
    2,000 characters. Notes are required for request_changes and reject and optional for approve (my
    choice, to be confirmed). The audit record of a report holds the recommendation and whether notes
    exist, never the notes. OPEN QUESTION for 6.4d: how an agent gets the guarantors' phone numbers
    (see the proposal in the owner's message of 22 December 2026). Nothing is decided yet.

    ## Approved 23 December 2026 (6.4b part 2: the agent's report)

130. **The report (6.4b):** POST /api/v1/agent/applications/:applicationId/report, for the role agent at the
    agent portal. The body is strict: recommendation (approve, request_changes or reject), a checklist of
    four required yes-or-no answers (guarantorsContacted, documentsReviewed, businessVisited,
    productsInspected, any of which may be no) and notes of up to 2,000 characters. Notes are required for
    request_changes and reject and optional for approve (the owner's answer). A blank value counts as not
    sent. In one transaction an atomic update, guarded by "assigned to this agent, status assigned, live",
    moves the application to report_received, appends the report to reports and a line to the history
    (from, to, when, agent), and the audit record application.report_submitted is written (the
    recommendation and whether notes exist, never the notes). Only one report is allowed per round: a
    second one answers 409 NOT_REPORTABLE. Every case that is not this agent's gets the same not-found
    answer as in decision 129. The success answer is the agent's detail view with their own reports. The
    report limit is the section-save limit (decision 114). Reports are never shown to the applicant, and no
    email is sent when one arrives (open item: reviewers find them by status).
131. **Reviewers read reports:** GET /api/v1/review/applications/:applicationId/reports needs
    applications.view and returns every report in the order they were made, each with the agent's name,
    recommendation, checklist, notes and time. Earlier rounds survive a request for changes because
    reports are only ever appended. Reading them is not audited, the same as viewing masked details
    (decision 128).
132. **Guarantor contact (owner approved 23 December 2026, built in the next step):** an agent may see only
    the two guarantors' phone numbers and addresses, only on a case assigned to them with status assigned
    (my choice, to be confirmed), with the fixed reason guarantor_contact. The audit record is written
    before the values are shown, and if it fails nothing is shown. Agents never see the ID number or the
    bank account number. Staff and admin keep the wider rule through applications.reveal in 6.4d.

133. **Guarantor contact (decision 132 built):** POST /api/v1/agent/applications/:applicationId/guarantor-contacts,
    for the role agent at the agent portal. It is a POST because it writes an audit record. The body must
    be empty (anything in it is refused), and the reason guarantor_contact is implied by the route. It works
    only on the agent's own case while the status is assigned. An own case already at report_received
    answers 409 NOT_AVAILABLE, and every other case gets the identical not-found answer of decision 129. It
    loads only the four protected guarantor values (never the ID number or the bank account number),
    decrypts them, writes the audit record sensitive.revealed (details: the reason and how many values
    existed, never a value) BEFORE answering, and answers with each guarantor's name, phone (in +234 form)
    and address, and nothing else. A missing or unreadable value comes back as null. Every look-up is
    audited, the answer is not cached, and the limit is the section-save limit (decision 114).

134. **Details of deciding (6.4c):** POST /api/v1/review/applications/:applicationId/decision needs
    vendors.approve (no admin bypass). The body is strict: decision (approve, request_changes or
    reject) and message (text up to 1,000 characters). The message is required for request_changes and
    reject, and refused for approve. A blank value counts as not sent. Allowed: from report_received any
    of the three, and from awaiting_assignment only reject (an obvious fake, decision 126). Anything
    else, including assigned with no report yet, a case already decided and a withdrawn one, answers 409
    NOT_DECIDABLE. An unknown id or a never-submitted application answers 404. One atomic update,
    guarded by the status that was read, sets approved (live stays true, so no second application is
    possible), changes_requested (live stays true, the applicant edits and sends it again, which goes
    back to awaiting_assignment and assignment starts over) or rejected (live false, so the vendor can
    reapply). It stores lastDecision (outcome, message, time, who), appends a history line with the
    reviewer's role and writes the audit entry application.approved, application.changes_requested or
    application.rejected in the same transaction. The audit details hold the previous status and whether
    a message exists, never the message. A later decision after a request for changes replaces
    lastDecision, and the earlier ones remain in the history and the audit log only. After the commit the
    vendor gets an email, which quotes the message for the last two, and a failed email is logged and
    never fails the decision. Approval does not let the vendor sell (Phase 7). The reviewer routes have no
    per-address rate limit yet (open item), because they are for signed-in staff and admin.

135. **Seeing the decision (6.4c part 2):** the applicant's own view gains decision: { outcome, message, at },
    or null. It shows only while the current status still matches the outcome (approved, changes_requested
    or rejected), so once the applicant sends the application again (awaiting_assignment) the old message
    disappears from their view. It never contains who decided. Reviewers see lastDecision in their detail,
    always, with the decider's id and name, and the earlier decisions of a long case stay in the history and
    audit log. Agents never see a decision or its message, because the message is written for the applicant
    and an agent's view is limited by decision 129 (to be revisited if agents need to know what was asked


136. **Downloading documents (6.4d part 1):** POST .../documents/:documentId/download, at
    /api/v1/review/applications/:applicationId (needs applications.view, no admin bypass) and at
    /api/v1/agent/applications/:applicationId (role agent, own case, status assigned or report_received,
    which is the same reach as the agent's detail view and is my choice, to be confirmed). It is a POST
    because it writes an audit record and so that the security token protects it: the screens will fetch
    the file and save it, not link to it. The scope rules are those of the detail views (decisions 128 and
    129), the document must belong to that application, and everything else, including bad ids, answers
    with one identical not-found answer. Order: find the application and the document, read and decrypt
    the file from the vault, write the audit record document.viewed (kind, format, size and the
    application id, never anything the applicant typed), and only then send the bytes. If the audit
    record cannot be written nothing is sent. A file that cannot be read (missing or damaged) answers 500
    DOCUMENT_UNAVAILABLE, is logged, and is not audited because nothing was shown. The response is the
    file with the content type we stored (only JPEG, PNG or PDF), Content-Disposition attachment with a
    name made from the kind, the document id and an extension (never an applicant's text), nosniff, a
    Content-Security-Policy of "sandbox; default-src 'none'", no-store and Content-Length. Our server never
    renders a file. The limit is the section-save limit (decision 114) with its own counters (a dedicated
    setting is an open item). Applicants cannot download their own documents (decision 116).


137. **Agent documents, and downloads by POST (owner delegated both on 26 December 2026, "whatever is best
    for the site"):** an agent may download documents only while the case is assigned, and no longer at
    report_received, so access to identity documents ends when their work is sent, as the guarantor
    look-up already does. Their detail view still lists the documents. This amends decision 136. Downloads
    stay POST, so the security token and the audit record protect them, and the screens will fetch the file
    and save it instead of linking to it.


138. **Revealing full values (6.4d part 2):** POST /api/v1/review/applications/:applicationId/reveal needs
    BOTH applications.view and applications.reveal (no admin bypass). The body is strict: field (idNumber,
    bankAccountNumber, guarantorFirstPhone, guarantorFirstAddress, guarantorSecondPhone or
    guarantorSecondAddress) and reason (identity_check, bank_check, guarantor_contact, fraud_review or
    applicant_query). Reasons are not tied to fields, because they exist for the audit trail. It works on
    any submitted application, whatever its status. Only the one requested encrypted value is loaded. The
    value is decrypted with its own record and field, the audit record sensitive.revealed (field and reason,
    never the value) is written BEFORE the answer, and if it fails nothing is shown. The answer holds only
    the field, the reason and the value. A value that was never given answers 409 NOT_PROVIDED and records
    nothing. A value that cannot be read, including one moved to another field, answers 500
    VALUE_UNAVAILABLE, is logged without the value and records nothing. Every other case that is not
    reachable gets the same not-found answer. The limit is 30 per 15 minutes per address, or the section-save
    limit if that is lower (a dedicated setting is an open item). Agents never use this route: they have
    the guarantor look-up of decision 133 and nothing else.

## Approved 27 December 2026 (6.5: the vendor portal)

139. **Plan:** 6.5a moves the account screens both portals need out of pages/storefront into
    features/account (and the draft Terms and Privacy pages into features/legal), changing no behaviour.
    6.5b is the vendor portal itself (its own page, dev port, header and the shared screens working for
    vendors). 6.5c is the application form, 6.5d document upload, and 6.5e the checks panel, submit,
    withdraw and the status page that shows the decision message. 6.6 is a by-hand pass in a real browser
    plus an NVDA pass on the vendor screens. The refactor is checked by the existing client tests passing
    unchanged apart from where they live.
140. **Vendor portal in development:** a second Vite dev server on port 5174 (strictPort) with its own
    entry page, so a refresh on a vendor address never shows the storefront. portals.js gives every portal
    the default origin http://localhost:5173 in development, shared, with the X-Portal header deciding, so
    ORIGINS_VENDOR=http://localhost:5174 must be added to .env. After that the vendor origin is 5174 only.
    .env is not watched by the API's dev watcher (decision 72), so the API must be stopped and started
    again after editing it. The server tests must set every ORIGINS_* to an empty value in the test
    settings, so a value in .env can never leak into them (done in 6.5b). The vendor portal's production
    address is not decided (the blueprint's proposal predates the name question).
141. **Shared screens and configuration:** a small PortalConfig context supplies the few facts that differ
    between portals (the portal name sent to the API, the registration address, the page heading and
    the home path), with defaults equal to today's storefront values so existing tests do not change. The
    vendor portal supplies its own (registration posts to /vendor/register and the heading reads "Create
    your vendor account"). The API client gains one method that sends a file as the raw body with content
    type application/octet-stream, with a 2-minute limit for uploads only (15 seconds stays for everything
    else). The browser's fetch cannot report upload progress, so the screen says "Uploading" and announces
    the result.
142. **The application form:** four sections on separate pages with their own save ("Save and continue" and
    "Save and come back later"). A protected value shows "Provided, ending 4567" and is changed by typing
    the whole value again. The category is a list from the public categories address. The ID expiry is a
    plain date field. GPS is two number fields (latitude and longitude) with an optional "Use my current
    location" button that says plainly it takes where the device is now, which may not be the shop (a map
    comes with the delivery work). Files are chosen with an ordinary file button, with no drag and drop,
    and the list shows kind, size and time with Replace and Remove. HEIC phone photos are not accepted, and
    the screen says to switch the camera to its most compatible setting or send a screenshot of the photo.
143. **Not in 6.5:** reviewer, agent and staff screens (Phases 11, 14 and 15), selling anything (Phase 7),
    and a vendor agreement checkbox. The server records consent to the Terms and the Privacy Policy only,
    so the vendor register screen has those same two boxes, and the missing vendor agreement is listed as a
    gap for the owner's lawyer.

144. **Portal differences by props, not a context (amends decision 141):** the shared screens take optional
    props whose defaults equal today's storefront values, so the existing tests do not change. RegisterPage
    takes registerPath, title and documentTitle. LoginPage and MfaStepPage take afterLoginPath (where a
    person lands when they did not arrive from a guarded page). The portal name sent to the API belongs to
    the API client: the vendor portal has its own client created with portal vendor.
145. **Vendor portal files:** client/src/vendor (layout, home page, app), the entry client/vendor.html with
    src/portals/main-vendor.jsx, the dev server config client/vite.vendor.config.js (port 5174, strictPort,
    serving vendor.html for every page request so a refresh never shows the storefront), the script
    dev:vendor, and vendor.html added to the production build. The vendor routes are the shared account
    screens (log in, second step, register against /vendor/register, verify email, reset password, account,
    security) plus the draft Terms and Privacy pages and a vendor home page.
146. **Vendor home in 6.5b:** a signed-out visitor sees what the portal is for and links to create an account
    and to log in. A signed-in vendor sees their application status in plain words, with the decision
    message after a request for changes or a rejection, and a plain error if it cannot be loaded. There is
    no button to start an application yet (6.5c). Vendors land on this page after logging in. Approval is
    described honestly: setting up a store is not available yet (Phase 7).

## Approved 31 December 2026 (6.5b additions)

147. **Additions to 144-146:** RedirectIfSignedIn takes an optional "to" (default /account), and the vendor
    portal sends signed-in people home. An application status the page does not know reads "We cannot show
    your status right now." A status that cannot be loaded has a "Try again" button. The guard also sends a
    person back to the guarded page they came from, using the same safe-path rule as decision 77. This fixes
    a storefront bug found while building 6.5b: after logging in from /account/security, the person landed
    on /account, because the guard redirected before the login page did.

148. **6.5c, the application form (adds to and amends decision 142):** the ID expiry is three boxes (day,
    month, year) instead of one date field, because a browser reports a half-typed date as empty and saving
    would then clear the stored one. The state is a list of the 36 states and the FCT. The browser warns
    before a page with unsaved changes is closed or refreshed, but not when a link inside the portal is
    used. The form appears only after the saved details have loaded, because the server clears an ordinary
    field that is not sent. Built in two parts: 6.5c-1 (start, section list, personal, bank) and 6.5c-2
    (business, guarantors).
149. **CLAUDE.md is not in the repository:** the repository is public, so the handoff notes stay on the
    owner's computer (.gitignore).

150. **6.5c-2 details:** the business page needs both the application and the category list before it shows
    the form. A saved category that is no longer offered stays selected and says so, and the server asks for
    another one on saving. The location is both numbers or neither. The location button is hidden when the
    browser cannot find a location, fills in the boxes without saving, and says how accurate the location is.

## Approved 1 January 2027 (6.5d: document upload)

151. **The documents page (amends decision 142):** a fifth section at /application/documents, with an ordinary
    file button and an Upload button for each kind, one upload at a time. Replace is offered only for kinds
    with a single file. For the government ID and the business photographs the person removes one file and
    uploads another, because the server cannot swap one of several. Removing asks first. The browser checks
    the size and the first bytes before sending, to save mobile data, with a separate message for HEIC
    photos, and the server still decides. After a lost connection the page reloads the list before anyone
    tries again, because the file may have been stored. The browser warns before closing during an upload.
    The kinds and formats come from the API. The 8 MB limit is not in its answer, so the client has its own
    copy of that number, and both must change together.

## Approved 1 January 2027 (6.5e: check, send, withdraw and follow)

152. **Sending and withdrawing (amends decisions 116 and 118):** the ID expiry date is required only for a
    driver's licence and an international passport. A voter's card and a National ID may have none (the
    owner's decision), but any date that is given must not have passed. /application/send shows the
    server's checks grouped by section, each linking to its own field, and the Send button only when
    nothing is missing. /application/withdraw explains that it cannot be undone and that a new application
    starts empty. After a lost connection the page reads the real status before offering another try. The
    status page shows a dated history that never says who made a change.

153. **NVDA testing moves to the end of the project (the owner's decision, 1 January 2027):** the vendor
    portal's screen reader pass (6.6) is postponed, not dropped, and must be done before launch. The
    checklist is docs/development/NVDA-CHECKLIST-6.6.md. Until then no vendor screen may be described as
    tested with a screen reader. New screens keep their automated accessibility and focus tests.

## Approved 1 January 2027 (7.1: the store behind an approved vendor)

154. **Stores:** approving an application creates the vendor's store in the same database transaction, so
    both happen or neither does. Only the business name and the category are copied. ID, bank and guarantor
    details are never copied. A vendor has one store, enforced by a unique index. The store's web address
    name is made from the business name, with a number added if it is taken. The store name stays the
    approved business name, and a reviewed way to change it can come with the Admin phase. Store features
    need an active store, which is checked separately from logging in. A suspended vendor can still log in
    and see the store's status. There is no screen for suspending yet. The command vendor:approve-test
    approves a test application through the real assign, report and approve code. It runs only when NODE_ENV
    is set to development, on a database on the same computer, for emails starting "vendor-test", and after
    the person types yes. Its agent and reviewer accounts are deactivated and their report says that no real
    checks were done.

## Approved 1 January 2027 (7.2: vendor dashboard and store profile)

155. **The dashboard and the store profile:** an approved vendor's home page shows their store first, then
    the application. Nothing is shown for sales, orders or earnings until those features exist, and the page
    says that customers cannot see the store yet. At /store the vendor can write a short description (up to
    160 characters) and a text about the store (up to 1,500). Both are optional plain text and never HTML.
    The name, category and web address name are shown as text and cannot be changed, and the server refuses
    a request that contains them. Saving needs an active store. Both texts must be sent, so a half-sent form
    cannot clear one. The audit log records which text changed, never the text. The limits are in both the
    client and the server and must change together. Long-text boxes let people type past the limit and then
    explain it, because cutting pasted text silently would lose it. The character count is announced only
    near the limit, after a pause. The approval email now invites the vendor to log in and set up the store.
    Contact details wait for branches (7.3) and the logo and banner for 7.4.

## Approved 1 January 2027 (7.3: branches)

156. **Branches:** a store has up to 20 branches (MAX_BRANCHES_PER_STORE), each with a name that is unique in
    the store, an address, a map location, a phone number, an optional email and opening hours. A day is
    closed, open all day, or open between two half-hour times in Nigerian time, and a closing time before the
    opening time is on the next day. The first open branch is the main one, and the vendor can choose another.
    A branch is closed and reopened but never deleted, because stock and orders will point to it. The main
    branch can be closed only when it is the only open one. Nothing is copied from the application by itself,
    because that address may be private: the vendor can ask for it when adding the first branch. Changes to
    one store's branches take turns in the database, and an index allows only one main branch. The location
    is GeoJSON with a 2dsphere index, for a later "near me" search, and must be roughly inside Nigeria, which
    catches swapped numbers. The audit log records which details changed, never what they say. Nobody checks
    a new branch yet, so each is marked "not checked". Before launch we must decide whether customers may see
    unchecked branches. Stock per branch is Phase 8 and delivery availability is Phase 13.

## Approved 1 January 2027 (7.4: pictures, the library, logo and banner)

157. **Shop pictures:** during development they are kept in a folder on this computer
    (server/storage/images, ignored by Git), behind one replaceable part (providers/images). Cloudinary, which
    the blueprint names, is connected before launch, after checking its prices and terms again. Shop pictures
    never share storage with the encrypted identity documents. Anyone with a picture's long random address can
    open it, and the upload page says so. A vendor uploads a JPEG, PNG or WebP of up to 8 MB, each side at
    least 200 pixels and at most 50 million pixels in all. The library sharp really opens it, turns it the
    right way up and makes three WebP copies (400, 1,000 and 2,000 pixels at most). The original is not kept,
    and hidden details such as the place where it was taken are removed. Two pictures are worked on at a time,
    to protect the server's memory. Every picture needs a description for people who cannot see it. Because
    the file is the whole request body, the description is sent in the address. A store can keep 200 pictures
    (MAX_MEDIA_PER_STORE). The logo is shown whole in a square. For the banner the vendor chooses the top,
    middle or bottom, because freehand cropping is hard with a keyboard or screen reader. A picture in use
    cannot be deleted. Changes that depend on each other in one store take turns (changeStore, now also used
    for branches). Changes from the blueprint: deleting is a POST, "replace" means choosing another picture,
    and promotional banners and category images wait for the features that use them.

## Approved 1 January 2027 (7.5: products on the server)

158. **Products:** a product has a name, a description, a category, a condition (new, used or refurbished), an
    optional brand, one to eight photos from the store's own library (the first is the main one), and up to
    three options of up to twenty choices each. Every combination of the choices, 100 at most, has its own
    price in whole kobo (1 naira to 1 billion naira), an optional stock code, and can be for sale or not. A
    product without options has one price. A store can have 500 products (MAX_PRODUCTS_PER_STORE). A product
    is a draft, published or archived. A draft needs only a name. Publishing needs everything customers need,
    and a change that would leave a published product incomplete is refused as a whole. Only a draft that was
    never published can be deleted. A combination that was on sale is kept but hidden when the vendor takes
    it away, because orders will point to it, and the same one comes back if it is added again. The web
    address is given at the first publishing and never changes. The vendor must confirm that the photos show
    the real item, again when other photos are chosen, and stock photos are refused. A picture used by any
    product, archived ones included, cannot be deleted. The whole product is sent with each change together
    with its version, so an old tab cannot overwrite newer work. The audit log records which details changed,
    and every changed price with the old and the new amount. Health and wellness products, which the
    blueprint allows only where the law permits, stay drafts until the owner has proper advice. Nobody checks
    products before they are published yet: checks by staff must be built before launch. Stock, weights and
    sizes for delivery are Phase 8 and later.

## Approved 2 January 2027 (7.6: the product pages)

159. **Product pages:** built in two parts: the list and the form for products with one price (7.6a), then
    options and combinations (7.6b). A price is typed in naira and turned into whole kobo from its digits,
    never by calculating with fractions. Photos are ticked in the library and put in order with buttons, so
    no dragging is needed. Choosing other photos takes away the confirmation that they show the real item,
    and the page says so. Publishing and archiving work only on what is saved, so unsaved changes must be
    saved first. When a product was changed in another tab, what was typed stays until the vendor asks for
    the latest version. After a lost connection the page reads the real product or list before it says
    whether something was saved. A suspended store can look at its products but not change them. The limits
    are in both the client and the server and must change together. Choices are added one at a time.
    When a whole option is added, each combination keeps the price it had before, and a new choice starts
    without a price. A removed choice gets its prices back if it is added again before saving.
