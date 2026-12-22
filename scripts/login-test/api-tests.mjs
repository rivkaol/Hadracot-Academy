const call=async(o,ip)=>{const r=await fetch('http://localhost:8787/api/hub',{method:'POST',headers:{'Content-Type':'application/json',...(ip?{'x-forwarded-for':ip}:{})},body:JSON.stringify(o)});return {s:r.status,j:await r.json().catch(()=>null)}};
const T=[];const t=async(name,o,expectOk,check)=>{const r=await call(o);let ok=(r.s===200)===expectOk; if(ok&&check) ok=check(r.j); T.push([ok,name,r.s]);};
const L=(email,password)=>({action:'login',email,password});
await t('9-digit stored, typed with 0',L('testnine@gmail.com','0521111111'),true);
await t('9-digit stored, typed without 0',L('testnine@gmail.com','521111111'),true);
await t('international +972',L('testnine@gmail.com','+972521111111'),true);
await t('972 without +',L('testnine@gmail.com','972521111111'),true);
await t('with dashes and spaces',L('testnine@gmail.com',' 052-111-1111 '),true);
await t('stored with 0, typed without',L('testzero@example.test','522222222'),true);
await t('wrong phone rejected',L('testnine@gmail.com','0521111112'),false);
await t('empty password rejected',L('testnine@gmail.com',''),false);
await t('gmail typed with dots, stored without',L('test.nine@gmail.com','0521111111'),true,j=>j.user.email==='testnine@gmail.com');
await t('gmail stored with dot, typed with dot',L('dotted.user@gmail.com','0523333333'),true,j=>j.user.email==='dotted.user@gmail.com');
await t('gmail stored with dot, typed without dot',L('dotteduser@gmail.com','0523333333'),false);
await t('no wrong account: other person password',L('dotted.user@gmail.com','0524444444'),false);
await t('no wrong account: dotteduser2 own login',L('dotteduser2@gmail.com','0524444444'),true,j=>j.user.name==='בדיקה אחרת בלי נקודה');
await t('uppercase email',L('Mixed.Case@Example.TEST','0525555555'),true);
await t('spaces around email',L('  testzero@example.test  ','0522222222'),true);
await t('unknown email rejected',L('nobody@example.test','0521111111'),false);
await t('buyer (not member) logs in, not member',L('buyer@example.test','0526666666'),true,j=>j.user.isClubMember===false&&String(j.user.purchasedProductIds||j.user.purchased||'').length>=0);
await t('lapsed logs in, not member (renewal screen)',L('lapsed@example.test','0527777777'),true,j=>j.user.isClubMember===false);
// progress for dotted user goes to the right row
await t('lastWatched saved (dotted)',{action:'lastWatched',email:'dotted.user@gmail.com',password:'0523333333',tutorialId:55},true);
await t('setCompleted saved',{action:'setCompleted',email:'testnine@gmail.com',password:'0521111111',tutorialId:55,done:true},true,j=>j.completed.includes(55));
await t('logout/login again keeps progress',L('testnine@gmail.com','521111111'),true,j=>JSON.stringify(j.user).includes('55'));
// token resume + measurement
const lg=await call(L('testnine@gmail.com','0521111111')); await t('token resume works',L('testnine@gmail.com',lg.j.token),true);

// ---- email code (OTP) ----
const outbox=async(to)=>(await call({action:'mockOutbox',to})).j.messages;
const codeOf=async(to)=>{const m=(await outbox(to))[0]; return m && (m.body.match(/(\d{6})/)||[])[1]};
await t('code: request for member says ok',{action:'requestCode',email:'testnine@gmail.com'},true);
const c1=await codeOf('testnine@gmail.com');
T.push([/^\d{6}$/.test(c1||''),'code: 6-digit code arrives in (mock) mailbox',0]);
await t('code: wrong code rejected',{action:'verifyCode',email:'testnine@gmail.com',code:c1==='000000'?'111111':'000000'},false);
await t('code: right code logs in + token',{action:'verifyCode',email:'Test.Nine@gmail.com',code:c1},true,j=>j.user.email==='testnine@gmail.com'&&j.token.startsWith('v1.'));
await t('code: same code cannot be used twice',{action:'verifyCode',email:'testnine@gmail.com',code:c1},false);
await t('code: unknown email gets the same answer',{action:'requestCode',email:'nobody2@example.test'},true,j=>j.ok===true);
T.push([(await outbox('nobody2@example.test')).length===0,'code: no mail sent to unknown email',0]);
await call({action:'requestCode',email:'dotted.user@gmail.com'}); const old=await codeOf('dotted.user@gmail.com');
await call({action:'requestCode',email:'dotted.user@gmail.com'}); const fresh=await codeOf('dotted.user@gmail.com');
await t('code: new code cancels the old one',{action:'verifyCode',email:'dotted.user@gmail.com',code:old},old===fresh);
await t('code: newest code works (gmail with dot)',{action:'verifyCode',email:'dotted.user@gmail.com',code:fresh},true,j=>j.user.email==='dotted.user@gmail.com');
await call({action:'requestCode',email:'mixed.case@example.test'}); const c3=await codeOf('mixed.case@example.test');
for(let i=0;i<5;i++) await call({action:'verifyCode',email:'mixed.case@example.test',code:c3==='123456'?'654321':'123456'});
await t('code: after 5 wrong tries the code dies',{action:'verifyCode',email:'mixed.case@example.test',code:c3},false);
await call({action:'requestCode',email:'lapsed@example.test'});await call({action:'requestCode',email:'lapsed@example.test'});await call({action:'requestCode',email:'lapsed@example.test'});
for(let i=0;i<2;i++) await call({action:'requestCode',email:'nobody2@example.test'});
await t('code: same limit for unknown email (no way to tell who is registered)',{action:'requestCode',email:'nobody2@example.test'},false);
{ await call({action:'requestCode',email:'qa-demo@example.invalid'}); const c=await codeOf('qa-demo@example.invalid');
  const rs=await Promise.all(Array.from({length:4},()=>call({action:'verifyCode',email:'qa-demo@example.invalid',code:c})));
  T.push([rs.filter(r=>r.s===200).length===1,'code: used in parallel, only one succeeds',0]); }
await t('code: max 3 codes per 15 min',{action:'requestCode',email:'lapsed@example.test'},false);
{ const fs=await import('node:fs');const f=new URL('./db.json',import.meta.url);const d=JSON.parse(fs.readFileSync(f));
  d.hadracot_login_codes.filter(r=>!r.used).forEach(r=>r.expires_at='2000-01-01T00:00:00Z'); fs.writeFileSync(f,JSON.stringify(d));
  const lc=(await outbox('lapsed@example.test'))[0].body.match(/(\d{6})/)[1];
  await t('code: expired code rejected',{action:'verifyCode',email:'lapsed@example.test',code:lc},false); }
// ---- permissions (security-audit 2-5) ----
{ const m=(await call(L('testnine@gmail.com','0521111111'))).j, b=(await call(L('buyer@example.test','0526666666'))).j;
  await t('auth: token of one account rejected for another',L('buyer@example.test',m.token),false);
  await t('auth: tampered token rejected',L('testnine@gmail.com',m.token.slice(0,-3)+'AAA'),false);
  await t('auth: buyer gets no group link',{action:'communityLink',email:'buyer@example.test',password:b.token},true,j=>j.url===null);
  await t('auth: test mode never returns the real group link',{action:'communityLink',email:'testnine@gmail.com',password:m.token},true,j=>j.url===null);
  await t('auth: notes need a sign-in',{action:'listNotes',email:'testnine@gmail.com'},false);
  await t('auth: admin list needs a key',{action:'adminLeads'},false);
  await t('auth: admin grant needs a key',{action:'adminGrantLesson',email:'buyer@example.test',tutorialId:5,adminKey:'x'},false);
  T.push([!/5\d{8}|password/.test(JSON.stringify(m.user)),'auth: response holds no phone or password',0]); }
for(let i=0;i<8;i++) await call(L('testzero@example.test','0599999999'));
await t('rate limit after 8 fails (429)',L('testzero@example.test','0522222222'),false,null);
{ const fs=await import('node:fs');const f=new URL('./db.json',import.meta.url);const d=JSON.parse(fs.readFileSync(f));
  while(d.hadracot_login_codes.length<60) d.hadracot_login_codes.push({id:'x'+d.hadracot_login_codes.length,email_key:'filler',code_hash:'x',attempts:0,used:true,created_at:new Date().toISOString()});
  fs.writeFileSync(f,JSON.stringify(d)); const r=await call({action:'requestCode',email:'dotteduser2@gmail.com'},'203.0.113.9'); T.push([r.s===503,'code: daily cap protects the Gmail quota',r.s]); }
const fs=await import('node:fs');const db=JSON.parse(fs.readFileSync(new URL('./db.json',import.meta.url)));
const fails=db.hadracot_events.filter(e=>e.event_name==='login_failed');
T.push([fails.every(e=>!JSON.stringify(e).match(/052|521111|password":/)),'failed-login log holds no password/phone',0]);
T.push([fails.filter(e=>e.email).every(e=>db.hadracot_users.some(u=>u.email===e.email)),'failed-login log stores only emails of existing members',0]);
T.push([db.hadracot_users.find(u=>u.email==='dotted.user@gmail.com').last_watched===55,'progress stored on correct (dotted) row',0]);
T.push([db.hadracot_events.some(e=>e.event_name==='login_success'&&e.email==='testnine@gmail.com'),'successful login recorded',0]);
T.push([db.hadracot_events.some(e=>e.event_name==='login_resumed'),'returning visit (token) recorded',0]);
T.push([db.hadracot_events.some(e=>e.event_name==='login_blocked'&&e.email==='testzero@example.test'),'blocked login recorded for member',0]);
T.push([!db.hadracot_events.some(e=>e.email==='nobody@example.test'),'no event for unknown email',0]);
T.push([db.hadracot_events.every(e=>!JSON.stringify(e).match(/05\d{8}|5\d{8}|v1\./)),'events hold no phone or token',0]);
T.push([!JSON.stringify(db.hadracot_login_codes).includes('@'),'codes table holds no email address',0]);
T.push([db.hadracot_login_codes.every(r=>!JSON.stringify(r).match(/"\d{6}"/)&&r.code_hash),'codes stored only as hash',0]);
T.push([db.hadracot_events.filter(e=>e.event_name.startsWith('login_code')).every(e=>!JSON.stringify(e).match(/\d{6}/)),'code events hold no code',0]);
T.push([db.hadracot_events.some(e=>e.event_name==='login_success'&&e.meta&&e.meta.reason==='code'),'code login recorded',0]);
for(const [ok,n,s] of T) console.log(ok?'PASS':'FAIL',n,s||'');
console.log(T.filter(x=>x[0]).length+'/'+T.length+' passed');
