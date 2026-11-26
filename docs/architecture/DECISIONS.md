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