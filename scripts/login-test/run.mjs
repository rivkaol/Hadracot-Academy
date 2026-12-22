// One command: reset test data, start the isolated server, run all tests, stop. `node scripts/login-test/run.mjs`
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
execFileSync(process.execPath, [here('./seed.mjs')], { stdio: 'inherit' });
const srv = spawn(process.execPath, [here('./server.mjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => srv.stdout.on('data', (d) => String(d).includes('8787') && ok()));
try { execFileSync(process.execPath, [here('./api-tests.mjs')], { stdio: 'inherit' }) } catch { process.exitCode = 1 }
srv.kill();
// Production without explicit activation: the code sign-in must be refused by the server itself.
{
  const env = { ...process.env, VERCEL_ENV: 'production', CLUB_MOCK_DB: '1', SUPABASE_URL: 'http://127.0.0.1:9', SUPABASE_SERVICE_ROLE: 'x', LOGIN_MAIL_URL: 'http://127.0.0.1:9' };
  delete env.LOGIN_CODE_ENABLED;
  const js = `const m=await import(${JSON.stringify(new URL('../../api/hub.js', import.meta.url).href)});let ok=true;
for(const action of ['requestCode','verifyCode','mockOutbox','mockReset']){let s=200;const res={status(c){s=c;return this},json(){return this},setHeader(){}};
await m.default({method:'POST',headers:{},body:{action,email:'',code:'123456'}},res);if(s!==(action.startsWith('mock')?401:404)){ok=false;console.log('FAIL production gate',action,s)}}
console.log(ok?'production gate: code sign-in refused by the server':'production gate BROKEN');process.exit(ok?0:1)`;
  try { execFileSync(process.execPath, ['--input-type=module', '-e', js], { stdio: ['ignore', 'inherit', 'ignore'], env }) } catch { process.exitCode = 1 }
}
