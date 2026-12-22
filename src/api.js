// חיבור האתר ל"שומר" בצד השרת (api/hub.js). האתר אף פעם לא נוגע ב-Supabase ישירות.
async function call(action, payload) {
  const res = await fetch('/api/hub', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  })
  if (!res.ok) {
    const err = new Error('api error')
    err.status = res.status
    err.data = await res.json().catch(() => null)
    throw err
  }
  return res.json()
}

// cred = { email, password }
export const apiLogin = (email, password) => call('login', { email, password })
// כניסה בקוד למייל
export const apiAuthOptions = () => call('authOptions', {})
export const apiRequestCode = (email) => call('requestCode', { email })
export const apiVerifyCode = (email, code) => call('verifyCode', { email, code })
export const apiMockOutbox = (to) => call('mockOutbox', { to }) // סביבת בדיקות בלבד
export const apiLastWatched = (cred, tutorialId) => call('lastWatched', { ...cred, tutorialId })
export const apiSetCompleted = (cred, tutorialId, done) =>
  call('setCompleted', { ...cred, tutorialId, done })
export const apiGetNote = (cred, tutorialId) => call('getNote', { ...cred, tutorialId })
export const apiSaveNote = (cred, tutorialId, text) => call('saveNote', { ...cred, tutorialId, text })
export const apiListNotes = (cred) => call('listNotes', { ...cred })
export const apiMarkOnboardingSeen = (cred) => call('markOnboardingSeen', { ...cred })
export const apiCommunityLink = (cred) => call('communityLink', { ...cred }) // -> { url } רק לחברה מחוברת
export const apiLogMemberProgress = (cred, p) => call('logMemberProgress', { ...cred, ...p }) // p: { tutorialId, seconds, durationSeconds, completed }

// לידים ומעקב (פעולות ציבוריות, בלי סיסמה)
export const apiRegisterLead = (lead) => call('registerLead', lead) // { name, email, phone }
export const apiGetTrialProgress = (p) => call('getTrialProgress', p) // { email, tutorialId } -> { maxSeconds, reachedLimit }
export const apiLogProgress = (p) => call('logProgress', p) // { email, tutorialId, tutorialTitle, seconds, reachedLimit, newAttempt }
export const apiAdminLeads = (adminKey) => call('adminLeads', { adminKey })
export const apiAdminGrantLesson = (adminKey, p) => call('adminGrantLesson', { adminKey, ...p }) // p: { email, name, phone, tutorialId }
export const apiTrackEvent = (p) => call('trackEvent', p) // { eventName, email, tutorialId, meta }
