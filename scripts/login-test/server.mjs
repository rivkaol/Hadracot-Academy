// Local API server: runs the real api/hub.js in isolated test mode (CLUB_MOCK_DB=1). Port 8787.
// No real database, no Google Sheet, no real emails: everything goes to scripts/login-test/db.json.
import http from 'node:http';
import { fileURLToPath } from 'node:url';
process.env.CLUB_MOCK_DB = '1';
process.env.VERCEL_ENV = 'development';
process.env.FAKE_DB = fileURLToPath(new URL('./db.json', import.meta.url));
process.env.ADMIN_KEY = 'test-admin-key';
for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE', 'SHEETS_WEBHOOK_URL', 'LOGIN_MAIL_URL']) delete process.env[k];
const { default: handler } = await import(new URL('../../api/hub.js', import.meta.url).href);
http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', async () => {
  const r = { method: req.method, body: b, headers: req.headers };
  const out = { statusCode: 200, status(c) { this.statusCode = c; return this }, setHeader(k, v) { res.setHeader(k, v) }, json(o) { res.writeHead(this.statusCode, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)) }, end(x) { res.writeHead(this.statusCode); res.end(x) } };
  try { await handler(r, out) } catch (e) { res.writeHead(500); res.end(String(e)) } }) }).listen(8787, () => console.log('test api (mock DB) on 8787'));
