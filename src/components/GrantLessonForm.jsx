import { useState, useMemo } from 'react'
import { KeyRound, Loader, CheckCircle, AlertCircle } from 'lucide-react'
import { apiAdminGrantLesson } from '../api'
import { flattenTutorials } from '../lib/catalogHelpers'

// Admin form: open one lesson for a woman who bought it. Rivka picks the lesson by name,
// never by number. Server side: adminGrantLesson in api/hub.js (writes hadracot_users + a
// lesson_granted log row in hadracot_events with the previous value).
const LOGIN_URL = 'https://academy.rivkaholtsberg.co.il/?login=1'

export default function GrantLessonForm({ adminKey, tutorialsData }) {
  const lessons = useMemo(
    () => flattenTutorials(tutorialsData).filter((t) => Number.isFinite(t.id) && t.id > 0)
      .sort((a, b) => a.title.localeCompare(b.title, 'he')),
    [tutorialsData]
  )
  const [form, setForm] = useState({ name: '', email: '', phone: '', tutorialId: '' })
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { ok, text }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const lessonTitle = lessons.find((t) => String(t.id) === form.tutorialId)?.title || ''

  const submit = async (e) => {
    e.preventDefault()
    if (!form.email || !form.tutorialId) return
    setBusy(true)
    setResult(null)
    try {
      const r = await apiAdminGrantLesson(adminKey, { ...form, tutorialId: Number(form.tutorialId) })
      const who = r.name || form.name || form.email
      const text =
        r.status === 'created'
          ? `נפתח. ${who} נרשמה עם ההדרכה "${lessonTitle}". כניסה: המייל שלה, והסיסמה היא מספר הטלפון שהוזן.`
          : r.status === 'added'
            ? `נפתח. ${who} כבר הייתה רשומה, וההדרכה "${lessonTitle}" נוספה לה. הסיסמה שלה נשארה כמו שהייתה.`
            : `${who} כבר הייתה פתוחה להדרכה "${lessonTitle}". לא שיניתי כלום.`
      setResult({ ok: true, text: r.isClubMember ? `${text} (היא חברת מועדון, כך שיש לה גם את כל השאר.)` : text })
      setForm({ name: '', email: '', phone: '', tutorialId: '' })
    } catch (err) {
      const msg = {
        401: 'מפתח הניהול לא תקין.',
        400: 'חסר משהו: מייל תקין, הדרכה, ולאישה חדשה גם טלפון.',
      }[err.status] || 'משהו השתבש, שום דבר לא נשמר. נסי שוב.'
      setResult({ ok: false, text: msg })
    } finally {
      setBusy(false)
    }
  }

  const input = 'w-full border border-gray-300 rounded-xl px-4 py-3 text-[17px] focus:outline-none focus:border-[#1F4A3A]'

  return (
    <section className="bg-[#EEF3EF] rounded-3xl p-6 md:p-8 mb-12">
      <h2 className="text-2xl font-bold text-[#1F4A3A] mb-1 flex items-center gap-2">
        <KeyRound size={22} /> פתיחת הדרכה לקונה
      </h2>
      <p className="text-[#4A433E] mb-6">מישהי קנתה הדרכה בודדת? ממלאים, בוחרים את ההדרכה, ולוחצים. היא יכולה להיכנס מיד.</p>

      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="block font-bold mb-1.5">מייל *</span>
          <input type="email" required dir="ltr" value={form.email} onChange={set('email')} className={input} />
        </label>
        <label className="block">
          <span className="block font-bold mb-1.5">טלפון (זו תהיה הסיסמה)</span>
          <input type="tel" dir="ltr" value={form.phone} onChange={set('phone')} placeholder="0521234567" className={input} />
        </label>
        <label className="block">
          <span className="block font-bold mb-1.5">שם</span>
          <input value={form.name} onChange={set('name')} className={input} />
        </label>
        <label className="block">
          <span className="block font-bold mb-1.5">איזו הדרכה קנתה *</span>
          <select required value={form.tutorialId} onChange={set('tutorialId')} className={input + ' bg-white'}>
            <option value="">{lessons.length ? 'בחרי הדרכה' : 'ההדרכות נטענות...'}</option>
            {lessons.map((t) => (
              <option key={t.id} value={t.id}>{t.title}</option>
            ))}
          </select>
        </label>

        <div className="md:col-span-2 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={busy}
            className="bg-[#1F4A3A] hover:bg-[#173A2D] disabled:opacity-60 text-white font-bold px-8 py-3.5 rounded-full flex items-center gap-2"
          >
            {busy && <Loader size={18} className="animate-spin" />}
            לפתוח לה את ההדרכה
          </button>
          <span className="text-[#6B625C] text-sm">אם היא כבר רשומה, ההדרכה פשוט תתווסף לה. לא צריך טלפון.</span>
        </div>
      </form>

      {result && (
        <div role="status" className={`mt-6 rounded-2xl p-4 flex items-start gap-3 ${result.ok ? 'bg-white text-[#173A2D]' : 'bg-[#F4E9ED] text-[#6A3447]'}`}>
          {result.ok ? <CheckCircle size={22} className="shrink-0 mt-0.5" /> : <AlertCircle size={22} className="shrink-0 mt-0.5" />}
          <div>
            <p className="font-bold">{result.text}</p>
            {result.ok && <p className="mt-1 text-[#4A433E]">קישור כניסה לשלוח לה: <span dir="ltr" className="select-all">{LOGIN_URL}</span></p>}
          </div>
        </div>
      )}
    </section>
  )
}
