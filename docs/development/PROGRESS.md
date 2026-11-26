# Development Progress

## Phase 1: Planning and architecture
Completed. Architecture document approved 22 November 2026.

## Phase 2: Project initialisation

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

MongoDB is not installed yet (planned for Phase 3).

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

### Next
Phase 3: MongoDB installation as a replica set, database connection and
identity models.
## Phase 3: MongoDB connection and identity models (complete)

### Installed versions (as reported by the tools on 22 November 2026)

| Tool | Version |
|---|---|
| MongoDB Server | 8.0.8 |
| mongosh | 2.3.1 |
| Mongoose | 9.12.3 |
| Vitest | 5.1.2 |

### Done so far
- OnVendorsite replica set rs0 running on port 27018. isWritablePrimary
  returned true.
- Server connects to the database before listening. The health route reports
  database connected or disconnected.

### Tests performed and results
- Health route with database running showed "database":"connected". Passed.
- Server with database stopped failed to start with ECONNREFUSED and a clear
  message. Passed.
- Transactions on the replica set: a completed transaction kept its data and a deliberately failed one rolled back (server/scripts/check-transactions.js). Passed.
- User model tests (11 tests, Vitest, against the onvendorsite_test database): validation, unique email, unique phone, permission rules and password hash hiding. Passed.

### Not done yet
- Sessions, login attempts, verification codes, invitations (Phase 4).
- Password hashing, MFA and any login logic (Phase 4).
- Access control on the database (required before staging and production).

## Phase 4: Authentication and security (in progress)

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
- Installed: zod 4.6.7, supertest 7.3.2, vitest 5.1.2.
- 46 automated tests passed across the project (20 new: 4 phone, 16
  registration).
- Not verified: response-time equality between new and duplicate
  registrations (both paths hash the password, but timing was not measured).
- Outstanding before launch: rate limiting, security headers and CORS, no email
  is sent yet (the response message promises a code that does not exist until
  step 3), phone ownership verification, legal text.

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
  returnDocument: 'after'. The console email adapter has not yet been checked
  by hand.
- Manual check (26 November 2026): registration and resend printed verification
  emails through the console adapter. An older code was rejected, and the
  newest code activated the account. Passed.
