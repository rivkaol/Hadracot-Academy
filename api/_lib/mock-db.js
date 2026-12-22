// מסד נתונים מדומה לסביבת הבדיקות (CLUB_MOCK_DB=1). בלי רשת, בלי מסד אמיתי, רק חשבונות בדיקה.
// מחקה את החלק של @supabase/supabase-js שהשרת משתמש בו. בזיכרון; אם FAKE_DB מוגדר, נשמר לקובץ (בדיקות מקומיות).
// ב-Vercel הנתונים מתאפסים מדי פעם (כל הפעלה מחדש של השרת) וחוזרים לנתוני ההתחלה. זה מכוון.
import fs from 'node:fs'

const now = () => new Date().toISOString()
const u = (email, name, password, extra = {}) => ({
  email, name, password, is_club_member: true, is_vip: false, purchased_products: '', completed: '',
  last_watched: null, has_seen_onboarding: false, created_at: now(), ...extra,
})
// חשבונות בדיקה בלבד. אף כתובת כאן לא מקבלת מייל אמיתי: במצב מדומה "מיילים" נכתבים לתיבה מדומה.
export function seedData() {
  return {
    hadracot_users: [
      u('testnine@gmail.com', 'בדיקה 9 ספרות', '521111111'), // שמורה בלי 0, כמו רוב החברות
      u('testzero@example.test', 'בדיקה עם 0', '0522222222'),
      u('dotted.user@gmail.com', 'בדיקה נקודה', '523333333'), // שמורה עם נקודה
      u('dotteduser2@gmail.com', 'בדיקה אחרת בלי נקודה', '524444444'), // אישה אחרת, אסור להתבלבל
      u('mixed.case@example.test', 'בדיקה אותיות', '525555555'),
      u('buyer@example.test', 'קונה הדרכה בודדת', '526666666', { is_club_member: false, purchased_products: '101' }),
      u('lapsed@example.test', 'מנוי שהסתיים', '527777777', { is_club_member: false }),
      u('qa-demo@example.invalid', 'הדגמה', '0500000000'),
    ],
    hadracot_events: [], hadracot_member_progress: [], hadracot_notes: [], hadracot_leads: [],
    hadracot_lead_progress: [], hadracot_auth_failures: [], hadracot_login_codes: [], mock_outbox: [],
  }
}

let memory = null
const FILE = process.env.FAKE_DB || ''
function load() {
  if (FILE) { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return seedData() } }
  return (memory ||= seedData())
}
function save(db) { if (FILE) fs.writeFileSync(FILE, JSON.stringify(db, null, 1)); else memory = db }

class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.lim = null; this.ord = null; this.one = false }
  select(c, o = {}) { if (o.count && o.head) this.countOnly = true; return this }
  eq(k, v) { this.f.push((r) => r[k] === v); return this }
  gte(k, v) { this.f.push((r) => String(r[k]) >= String(v)); return this }
  gt(k, v) { this.f.push((r) => String(r[k]) > String(v)); return this }
  is(k, v) { this.f.push((r) => (r[k] ?? null) === v); return this }
  in(k, arr) { this.f.push((r) => arr.includes(r[k])); return this }
  limit(n) { this.lim = n; return this }
  order(k, { ascending = true } = {}) { this.ord = [k, ascending]; return this }
  maybeSingle() { this.one = true; return this }
  single() { this.one = true; return this }
  insert(o) { this.op = 'insert'; this.payload = [].concat(o); return this }
  upsert(o, { onConflict = 'email' } = {}) { this.op = 'upsert'; this.payload = [].concat(o); this.key = onConflict; return this }
  update(o) { this.op = 'update'; this.payload = o; return this }
  delete() { this.op = 'delete'; return this }
  then(res, rej) { try { res(this.run()) } catch (e) { rej ? rej(e) : res({ data: null, error: e }) } }
  run() {
    const db = load(); const rows = (db[this.t] ||= [])
    if (this.op === 'insert') {
      const added = this.payload.map((p) => ({ id: rows.length + 1 + Math.random().toString(36).slice(2, 6), created_at: now(), ...p }))
      rows.push(...added); save(db); return { data: added, error: null }
    }
    if (this.op === 'upsert') {
      const keys = this.key.split(',')
      for (const p of this.payload) { const i = rows.findIndex((r) => keys.every((k) => r[k] === p[k])); if (i >= 0) rows[i] = { ...rows[i], ...p }; else rows.push({ created_at: now(), ...p }) }
      save(db); return { data: this.payload, error: null }
    }
    let m = rows.filter((r) => this.f.every((f) => f(r)))
    if (this.op === 'update') { m.forEach((r) => Object.assign(r, this.payload)); save(db); return { data: m, error: null } }
    if (this.op === 'delete') { db[this.t] = rows.filter((r) => !m.includes(r)); save(db); return { data: m, error: null } }
    if (this.countOnly) return { count: m.length, data: null, error: null }
    if (this.ord) { const [k, a] = this.ord; m = [...m].sort((x, y) => (x[k] > y[k] ? 1 : x[k] < y[k] ? -1 : 0) * (a ? 1 : -1)) }
    if (this.lim != null) m = m.slice(0, this.lim)
    if (this.one) { if (m.length > 1) return { data: null, error: new Error('multiple rows') }; return { data: m[0] || null, error: null } }
    return { data: m, error: null }
  }
}
export function createMockClient() { return { from: (t) => new Q(t) } }
export function resetMockDb() { save(seedData()) }
