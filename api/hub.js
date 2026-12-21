// "השומר" — פונקציית שרת אחת שמדברת עם טבלת hadracot_users ב-Supabase.
// המפתח הסודי (service_role) נשאר כאן בצד השרת ולעולם לא נחשף לאתר הציבורי.
import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE,
  { auth: { persistSession: false } }
)

// ג'ימייל מתעלם מנקודות ומ-+alias — מנרמלים זהה לייבוא כדי שאף אחת לא תינעל בחוץ.
function normEmail(e = '') {
  e = String(e).trim().toLowerCase()
  const at = e.indexOf('@')
  if (at === -1) return e
  let local = e.slice(0, at)
  let domain = e.slice(at + 1)
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.split('+')[0].replace(/\./g, '')
    domain = 'gmail.com'
  }
  return local + '@' + domain
}

// שולח אירוע בזמן אמת לגיליון גוגל (Apps Script Webhook), אם הוגדר URL ב-env.
// נכשל בשקט — לעולם לא חוסם את הרשמת האורחת או את הצפייה.
async function pushToSheet(payload) {
  const url = process.env.SHEETS_WEBHOOK_URL
  if (!url) return
  // הגנת timeout: אם הגיליון איטי/תקוע — לא חוסמים את השרת (הנתונים כבר נשמרו ב-Supabase לפני כן).
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: process.env.SHEETS_WEBHOOK_SECRET || '', ...payload }),
      signal: ctrl.signal,
    })
  } catch (e) {
    console.error('sheet webhook failed:', e)
  } finally {
    clearTimeout(timer)
  }
}

// טלפון ישראלי לצורך השוואה: משאיר ספרות בלבד, 972 → 0. הסיסמה של מנויה = הטלפון שלה.
function normPhone(raw = '') {
  let d = String(raw).replace(/\D/g, '')
  if (d.startsWith('972')) d = '0' + d.slice(3)
  return d
}

// ---- אבטחה (21.12.2026) ----
// אסימון כניסה: הדפדפן שומר אסימון חתום ל-30 יום במקום הטלפון/הסיסמה.
// החתימה כוללת את הסיסמה השמורה, כך ששינוי סיסמה מנתק את כל המכשירים.
const SESSION_DAYS = 30
function sessionKey() {
  const base = process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE || ''
  return crypto.createHash('sha256').update('hadracot-session:' + base).digest()
}
function sign(email, exp, storedPw) {
  return crypto.createHmac('sha256', sessionKey()).update(`${email}|${exp}|${storedPw}`).digest('base64url')
}
function makeToken(email, storedPw) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400
  return `v1.${Buffer.from(email).toString('base64url')}.${exp}.${sign(email, exp, storedPw)}`
}
function safeEqual(a, b) {
  const A = Buffer.from(String(a))
  const B = Buffer.from(String(b))
  return A.length === B.length && crypto.timingSafeEqual(A, B)
}
function checkCredential(user, email, secret) {
  if (!user || !secret) return false
  const storedPw = String(user.password || '')
  if (secret.startsWith('v1.')) {
    const [, e64, expStr, sig] = secret.split('.')
    const exp = Number(expStr)
    if (!e64 || !sig || !Number.isFinite(exp) || exp < Date.now() / 1000) return false
    if (Buffer.from(e64, 'base64url').toString() !== email) return false
    return safeEqual(sig, sign(email, exp, storedPw))
  }
  if (storedPw === '') return false
  if (safeEqual(storedPw, secret)) return true
  // הסיסמה היא הטלפון. מערכת התשלום שולחת אותו כמספר, ולכן ברוב החשבונות הוא נשמר בלי ה-0 בהתחלה.
  // משווים את הטלפון בכל צורה (0501234567 / 501234567 / 972501234567 / עם מקפים) — זה אותו סוד בדיוק.
  const a = phoneKey(storedPw)
  const b = phoneKey(secret)
  return a.length >= 8 && safeEqual(a, b)
}
function phoneKey(v) {
  let d = String(v || '').replace(/\D/g, '')
  if (d.startsWith('972')) d = d.slice(3)
  return d.replace(/^0+/, '')
}

// הגבלת ניסיונות כושלים (מייל + IP), כדי שאי אפשר לנחש טלפונים או מפתח אדמין.
const FAIL_WINDOW_MIN = 15
const MAX_FAILS_PER_KEY = 8
const MAX_FAILS_PER_IP = 30 // נספר רק לניסיונות עם מייל, כדי לא לחסום משתמשות שחולקות IP (סלולר)
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || '').split(',')[0].trim() || 'unknown'
}
async function tooManyFails(key, ip) {
  try {
    const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60000).toISOString()
    const [{ count: byKey }, { count: byIp }] = await Promise.all([
      supabase.from('hadracot_auth_failures').select('id', { count: 'exact', head: true }).eq('key', key).gte('created_at', since),
      supabase.from('hadracot_auth_failures').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', since),
    ])
    return (byKey || 0) >= MAX_FAILS_PER_KEY || (byIp || 0) >= MAX_FAILS_PER_IP
  } catch (e) {
    console.error('rate-limit check failed', e)
    return false
  }
}
async function recordFail(key, ip, kind) {
  try {
    await supabase.from('hadracot_auth_failures').insert({ key, ip, kind })
  } catch (e) {
    console.error('rate-limit record failed', e)
  }
}

const csvToIds = (s) =>
  String(s || '')
    .split(',')
    .map((x) => String(x).trim())
    .filter((x) => x !== '')
    .map(Number)
    .filter((n) => !isNaN(n))

const idsToCsv = (arr) =>
  Array.from(new Set(arr.map(Number).filter((n) => !isNaN(n)))).join(',')

async function getUser(email) {
  const { data, error } = await supabase
    .from('hadracot_users')
    .select('*')
    .eq('email', email)
    .maybeSingle()
  if (error) throw error
  return data
}

function publicUser(u) {
  return {
    email: u.email,
    name: u.name || String(u.email || '').split('@')[0],
    isClubMember: u.is_club_member === true,
    isVip: u.is_vip === true,
    hasSeenOnboarding: u.has_seen_onboarding === true,
    purchasedProductIds: csvToIds(u.purchased_products),
    completed: csvToIds(u.completed),
    lastWatched: u.last_watched || null,
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
    const action = body.action
    const email = normEmail(body.email)
    const password = String(body.password || '').trim()

    // ---- פעולות ציבוריות (בלי סיסמה): לידים, מעקב מעורבות, דף אדמין ----

    // הרשמת ליד (שם+טלפון+מייל) לפני צפייה בטעימה
    if (action === 'registerLead') {
      if (!email) return res.status(400).json({ error: 'email' })
      const leadName = String(body.name || '').trim()
      const leadPhone = String(body.phone || '').trim()
      const phoneNorm = normPhone(leadPhone)
      const now = new Date().toISOString()

      // מנויה שנרשמה בטעות כאורחת → למסך ההתחברות עם המייל מוכן מראש.
      // 21.12.2026 (אבטחה): אין יותר התחברות אוטומטית מטופס הליד, ואין חיפוש לפי טלפון.
      // קודם, מי שהקלידה טלפון של חברה נכנסה לחשבון שלה וקיבלה את המייל שלה.
      void phoneNorm
      const member = await getUser(email)
      if (member) return res.json({ knownMemberEmail: member.email })

      // אורחת רגילה — שמירה כליד + זרימה לגיליון גוגל
      await supabase.from('hadracot_leads').upsert(
        { email, name: leadName, phone: leadPhone, updated_at: now },
        { onConflict: 'email' }
      )
      await pushToSheet({ type: 'lead', email, name: leadName, phone: leadPhone, when: now })
      return res.json({ ok: true })
    }

    // שליפת ההתקדמות הקיימת בטעימה — כדי שרענון/כניסה חוזרת לא יאפסו את 5 הדקות,
    // ושמי שכבר הגיעה לגבול תקבל את השער מיד בלי צפייה נוספת.
    if (action === 'getTrialProgress') {
      if (!email) return res.json({ maxSeconds: 0, reachedLimit: false })
      const tid = Number(body.tutorialId)
      if (isNaN(tid)) return res.json({ maxSeconds: 0, reachedLimit: false })
      const { data } = await supabase
        .from('hadracot_lead_progress')
        .select('max_seconds,reached_limit')
        .eq('email', email)
        .eq('tutorial_id', tid)
        .maybeSingle()
      return res.json({ maxSeconds: data?.max_seconds || 0, reachedLimit: data?.reached_limit === true })
    }

    // רישום מעורבות: כמה שניות צפתה, האם סיימה, כמה פעמים נכנסה
    if (action === 'logProgress') {
      if (!email) return res.json({ ok: false })
      const tid = Number(body.tutorialId)
      if (isNaN(tid)) return res.json({ ok: false })
      const secs = Math.max(0, Math.round(Number(body.seconds) || 0))
      const { data: existing } = await supabase
        .from('hadracot_lead_progress')
        .select('max_seconds,attempts,reached_limit')
        .eq('email', email)
        .eq('tutorial_id', tid)
        .maybeSingle()
      const prevAttempts = existing?.attempts || 0
      await supabase.from('hadracot_lead_progress').upsert(
        {
          email,
          tutorial_id: tid,
          tutorial_title: String(body.tutorialTitle || '').slice(0, 300),
          max_seconds: Math.max(secs, existing?.max_seconds || 0),
          attempts: existing ? (body.newAttempt ? prevAttempts + 1 : prevAttempts) : 1,
          reached_limit: body.reachedLimit === true || existing?.reached_limit || false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'email,tutorial_id' }
      )
      // "נראתה לאחרונה" (משפיע רק אם זו ליד; משתמשת רשומה — 0 שורות, לא מזיק)
      await supabase.from('hadracot_leads').update({ updated_at: new Date().toISOString() }).eq('email', email)

      // זרימה בזמן אמת לגיליון גוגל — רק ברגעים חשובים (לא בכל פינג של 20 שניות):
      // פתיחת סרטון חדש, או הרגע שבו הפכה ל"חמה" (סיימה את כל 5 הדקות).
      const isOpen = body.newAttempt === true
      const becameHot = body.reachedLimit === true && !existing?.reached_limit
      if (isOpen || becameHot) {
        const { data: leadRow } = await supabase
          .from('hadracot_leads')
          .select('name,phone')
          .eq('email', email)
          .maybeSingle()
        await pushToSheet({
          type: becameHot ? 'hot' : 'open',
          email,
          name: leadRow?.name || '',
          phone: leadRow?.phone || '',
          tutorialId: tid,
          tutorialTitle: String(body.tutorialTitle || '').slice(0, 300),
          minutes: Math.round((secs / 60) * 10) / 10,
          when: new Date().toISOString(),
        })
      }
      return res.json({ ok: true })
    }

    // Analytics: אירוע יחיד מהאפליקציה או מדף /join. ציבורי (מותר גם לפני התחברות/הרשמה).
    // נשמר בטבלת hadracot_events (מדידת משפך ההצטרפות) וגם נשלח לגיליון כמו קודם. נכשל בשקט.
    if (action === 'trackEvent') {
      const eventName = String(body.eventName || '').slice(0, 100)
      if (!eventName) return res.json({ ok: false })
      const tutorialId = body.tutorialId != null ? Number(body.tutorialId) : null
      let meta = body.meta && typeof body.meta === 'object' ? body.meta : {}
      if (JSON.stringify(meta).length > 1000) meta = {}
      const { error: eventError } = await supabase.from('hadracot_events').insert({
        event_name: eventName,
        email: email || null,
        tutorial_id: Number.isFinite(tutorialId) ? tutorialId : null,
        src: String(meta.src || '').slice(0, 60) || null,
        meta,
      })
      if (eventError) console.error('event insert failed:', eventError.message)
      await pushToSheet({
        type: 'event',
        eventName,
        email: email || '',
        tutorialId,
        meta,
        when: new Date().toISOString(),
      })
      return res.json({ ok: true })
    }

    // דף אדמין: כל הלידים עם סיכום מעורבות. מוגן במפתח סודי (ADMIN_KEY ב-Vercel).
    if (action === 'adminLeads') {
      const ip = clientIp(req)
      if (await tooManyFails('admin', ip)) return res.status(429).json({ error: 'rate' })
      if (!process.env.ADMIN_KEY || !safeEqual(String(body.adminKey || ''), process.env.ADMIN_KEY)) {
        await recordFail('admin', ip, 'admin')
        return res.status(401).json({ error: 'admin' })
      }
      const { data: leads } = await supabase.from('hadracot_leads').select('*').order('updated_at', { ascending: false })
      const { data: progress } = await supabase.from('hadracot_lead_progress').select('*')
      const byEmail = {}
      for (const p of progress || []) {
        const a = byEmail[p.email] || (byEmail[p.email] = { tutorials: 0, totalSeconds: 0, reached: 0, items: [] })
        a.tutorials += 1
        a.totalSeconds += p.max_seconds || 0
        if (p.reached_limit) a.reached += 1
        a.items.push({
          tutorialId: p.tutorial_id,
          title: p.tutorial_title,
          maxSeconds: p.max_seconds,
          reachedLimit: p.reached_limit,
          attempts: p.attempts,
          openedAt: p.updated_at, // התאריך שבו פתחה את הסרטון לאחרונה
          firstOpenedAt: p.created_at || p.updated_at, // הפעם הראשונה שפתחה
        })
        if (!a.lastActivity || (p.updated_at && p.updated_at > a.lastActivity)) a.lastActivity = p.updated_at
      }
      const rows = (leads || []).map((l) => ({
        email: l.email,
        name: l.name,
        phone: l.phone,
        createdAt: l.created_at,
        lastSeen: l.updated_at,
        tutorials: 0,
        totalSeconds: 0,
        reached: 0,
        items: [],
        ...(byEmail[l.email] || {}),
      }))
      return res.json({ leads: rows })
    }

    // דף אדמין: פתיחת הדרכה בודדת לקונה. מוגן ב-ADMIN_KEY.
    // קיימת → מוסיפים את ההדרכה ל-purchased_products (סיסמה וחברות לא נוגעים).
    // לא קיימת → שורה חדשה: is_club_member=false, סיסמה = הטלפון (ספרות בלבד, עם 0 בהתחלה).
    // כל פתיחה נרשמת ב-hadracot_events (lesson_granted) עם המצב הקודם — כדי שאפשר לבדוק ולהחזיר.
    if (action === 'adminGrantLesson') {
      const ip = clientIp(req)
      if (await tooManyFails('admin', ip)) return res.status(429).json({ error: 'rate' })
      if (!process.env.ADMIN_KEY || !safeEqual(String(body.adminKey || ''), process.env.ADMIN_KEY)) {
        await recordFail('admin', ip, 'admin')
        return res.status(401).json({ error: 'admin' })
      }
      const tid = Number(body.tutorialId)
      if (!email || !email.includes('@')) return res.status(400).json({ error: 'email' })
      if (!Number.isFinite(tid) || tid <= 0) return res.status(400).json({ error: 'tutorial' })

      const rawEmail = String(body.email || '').trim().toLowerCase()
      const existing = (await getUser(email)) || (rawEmail !== email ? await getUser(rawEmail) : null)

      if (existing) {
        const before = existing.purchased_products || ''
        const ids = csvToIds(before)
        const already = ids.includes(tid)
        const after = idsToCsv([...ids, tid])
        if (!already) {
          const { error } = await supabase
            .from('hadracot_users')
            .update({ purchased_products: after })
            .eq('email', existing.email)
          if (error) throw error
        }
        await supabase.from('hadracot_events').insert({
          event_name: 'lesson_granted',
          email: existing.email,
          tutorial_id: tid,
          meta: { created: false, before, after, already },
        })
        return res.json({
          status: already ? 'already' : 'added',
          name: existing.name || '',
          isClubMember: existing.is_club_member === true,
        })
      }

      let phone = String(body.phone || '').replace(/\D/g, '')
      if (phone.startsWith('972')) phone = '0' + phone.slice(3)
      if (phone && !phone.startsWith('0')) phone = '0' + phone
      if (phone.length < 9) return res.status(400).json({ error: 'phone' })
      const name = String(body.name || '').trim().slice(0, 100)
      const { error } = await supabase.from('hadracot_users').insert({
        email,
        name,
        password: phone,
        is_club_member: false,
        purchased_products: String(tid),
        created_at: new Date().toISOString(),
      })
      if (error) throw error
      await supabase.from('hadracot_events').insert({
        event_name: 'lesson_granted',
        email,
        tutorial_id: tid,
        meta: { created: true, before: null, after: String(tid) },
      })
      return res.json({ status: 'created', name })
    }

    // ---- מכאן ואילך: פעולות חברות המזוהות לפי מייל+סיסמה. סיסמה שגויה => 401 ----
    // password = הסיסמה מטופס הכניסה, או אסימון כניסה (v1.…) שנשמר בדפדפן.
    const ip = clientIp(req)
    if (await tooManyFails('u:' + email, ip)) return res.status(429).json({ error: 'rate' })
    const user = email ? await getUser(email) : null
    if (!checkCredential(user, email, password)) {
      if (email) await recordFail('u:' + email, ip, action === 'login' ? 'login' : 'action')
      return res.status(401).json({ error: 'auth' })
    }

    if (action === 'login') {
      return res.json({ user: publicUser(user), token: makeToken(email, String(user.password || '')) })
    }

    // קישור קבוצת הוואטסאפ של המועדון: רק לחברה/VIP מחוברת, מהשרת בלבד (לא בקוד הציבורי).
    // הקישור עצמו נשמר במשתנה סביבה CLUB_WHATSAPP_URL ב-Vercel, כך שאיפוס קישור לא דורש שינוי קוד.
    if (action === 'communityLink') {
      res.setHeader('Cache-Control', 'private, no-store')
      const allowed = user.is_club_member === true || user.is_vip === true
      return res.json({ url: allowed ? process.env.CLUB_WHATSAPP_URL || null : null })
    }

    if (action === 'lastWatched') {
      await supabase
        .from('hadracot_users')
        .update({ last_watched: Number(body.tutorialId) })
        .eq('email', email)
      return res.json({ ok: true })
    }

    if (action === 'setCompleted') {
      const ids = csvToIds(user.completed)
      const tid = Number(body.tutorialId)
      const next = body.done ? [...ids, tid] : ids.filter((i) => i !== tid)
      await supabase
        .from('hadracot_users')
        .update({ completed: idsToCsv(next) })
        .eq('email', email)
      return res.json({ ok: true, completed: Array.from(new Set(next)) })
    }

    if (action === 'markOnboardingSeen') {
      await supabase
        .from('hadracot_users')
        .update({ has_seen_onboarding: true })
        .eq('email', email)
      return res.json({ ok: true })
    }

    // מעקב התקדמות לחברות/רוכשות מחוברות (מקביל ל-logProgress של לידים, אך בטבלה נפרדת).
    if (action === 'logMemberProgress') {
      const tid = Number(body.tutorialId)
      if (isNaN(tid)) return res.json({ ok: false })
      const secs = Math.max(0, Math.round(Number(body.seconds) || 0))
      const { data: existing } = await supabase
        .from('hadracot_member_progress')
        .select('watched_seconds,completed')
        .eq('email', email)
        .eq('tutorial_id', tid)
        .maybeSingle()
      const nowIso = new Date().toISOString()
      // completed: אם נשלח מפורשות (true/false) — זה הערך; אם לא נשלח (עדכון התקדמות
      // רגיל בלי סימון) — משמרים את מה שכבר קיים. כך אפשר גם לבטל סימון "הושלם".
      const hasExplicitCompleted = typeof body.completed === 'boolean'
      const nextCompleted = hasExplicitCompleted ? body.completed : existing?.completed || false
      await supabase.from('hadracot_member_progress').upsert(
        {
          email,
          tutorial_id: tid,
          watched_seconds: Math.max(secs, existing?.watched_seconds || 0),
          duration_seconds: body.durationSeconds != null ? Number(body.durationSeconds) : undefined,
          completed: nextCompleted,
          last_watched_at: nowIso,
          completed_at: nextCompleted ? (existing?.completed ? undefined : nowIso) : null,
        },
        { onConflict: 'email,tutorial_id' }
      )
      return res.json({ ok: true })
    }

    if (action === 'getNote') {
      const { data } = await supabase
        .from('hadracot_notes')
        .select('text')
        .eq('email', email)
        .eq('tutorial_id', Number(body.tutorialId))
        .maybeSingle()
      return res.json({ text: data?.text || '' })
    }

    if (action === 'saveNote') {
      await supabase.from('hadracot_notes').upsert(
        {
          email,
          tutorial_id: Number(body.tutorialId),
          text: String(body.text || ''),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'email,tutorial_id' }
      )
      return res.json({ ok: true })
    }

    if (action === 'listNotes') {
      const { data } = await supabase
        .from('hadracot_notes')
        .select('tutorial_id,text')
        .eq('email', email)
      const notes = (data || [])
        .filter((n) => n.text && String(n.text).trim())
        .map((n) => ({ tutorialId: Number(n.tutorial_id), text: n.text }))
      return res.json({ notes })
    }

    return res.status(400).json({ error: 'unknown action' })
  } catch (e) {
    console.error('hub error:', e)
    return res.status(500).json({ error: 'server' })
  }
}
