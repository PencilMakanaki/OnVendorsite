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
EOF