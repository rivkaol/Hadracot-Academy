# Isolated test environment (no real data, no network)
Mock mode: api/hub.js uses api/_lib/mock-db.js (test accounts only). No Supabase, no Google Sheet, no email, no group link.
- Vercel preview: always mock (VERCEL_ENV=preview). Data resets when the server instance restarts, and instances do not share data.
- Production: never mock.
- Local: CLUB_MOCK_DB=1 (server.mjs sets it).

    node scripts/login-test/run.mjs      # reset data, start server on 8787, run all tests, stop

Not covered here: real email delivery, Make, Invoice4U, UChat/ManyChat, Supabase constraints/RLS.
