import { useState, useEffect } from 'react'
import { ChevronRight, Mail, KeyRound, Loader, Sparkles, MessageCircle } from 'lucide-react'
import { pricingConfig } from '../pricing'
import { apiAuthOptions, apiRequestCode, apiMockOutbox } from '../api'

export default function LoginScreen({ onLogin, onCancel, isLoading, error, pendingTutorial, clearError, prefillEmail, knownMember }) {
  const [emailInput, setEmailInput] = useState(prefillEmail || '')
  const [passwordInput, setPasswordInput] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  // כניסה בקוד למייל: מופיעה רק כשהשרת אומר שהיא פעילה
  const [codeEnabled, setCodeEnabled] = useState(false)
  const [isMock, setIsMock] = useState(false)
  const [mode, setMode] = useState('phone') // 'code' | 'phone'
  const [codeSentTo, setCodeSentTo] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [sending, setSending] = useState(false)
  const [codeMsg, setCodeMsg] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [mockCode, setMockCode] = useState('')

  useEffect(() => {
    apiAuthOptions()
      .then((o) => { if (o.code) { setCodeEnabled(true); setMode('code') } setIsMock(!!o.mock) })
      .catch(() => {})
  }, [])
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const sendCode = async () => {
    const em = emailInput.trim()
    if (!em || sending || cooldown > 0) return
    setSending(true); setCodeMsg(''); if (clearError) clearError()
    try {
      await apiRequestCode(em)
      setCodeSentTo(em); setCodeInput(''); setCooldown(30)
      if (isMock) {
        const { messages } = await apiMockOutbox(em.toLowerCase())
        setMockCode(((messages[0] && messages[0].body) || '').match(/\d{6}/)?.[0] || '')
      }
    } catch (e) {
      setCodeMsg(e.status === 429
        ? 'ביקשת כמה קודים ברצף, אז עצרנו לרגע. אפשר לבקש שוב בעוד רבע שעה, או לכתוב לי בוואטסאפ.'
        : e.status === 503
        ? 'אי אפשר לשלוח קוד כרגע. אפשר להיכנס עם מספר הטלפון, בקישור למטה.'
        : 'לא הצלחנו לשלוח קוד כרגע. בדקי את החיבור לאינטרנט ונסי שוב.')
    }
    setSending(false)
  }
  const submitCode = (value) => {
    const c = String(value).replace(/\D/g, '').slice(0, 6)
    setCodeInput(c)
    if (c.length === 6 && !isLoading) onLogin(codeSentTo, 'code:' + c, remember)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (emailInput.trim() && passwordInput.trim()) {
      onLogin(emailInput.trim(), passwordInput.trim(), remember)
    }
  }

  const handleEmailAppend = (domain) => {
    setEmailInput((prev) => (prev.includes('@') ? prev.split('@')[0] + domain : prev + domain))
    if (clearError) clearError()
  }

  const purchaseUrl =
    pendingTutorial?.landingPageUrl ||
    `${pricingConfig.whatsappBaseUrl}?text=${encodeURIComponent('היי רבקה, אשמח לקבל פרטים ולינק רכישה להדרכה: ' + (pendingTutorial?.title || ''))}`

  const helpUrl = `${pricingConfig.whatsappBaseUrl}?text=${encodeURIComponent('היי רבקה, אני לא מצליחה להיכנס למועדון')}`

  return (
    // "הלב": רקע ורוד-שזיף רך, כרטיס לבן עם פס שזיף עליון ותמונה של רבקה. הטופס עצמו נשאר ישר ונקי.
    <div className="flex-1 flex flex-col items-center justify-center p-4 bg-[#F4E9ED] pb-10">
      <div className="w-full max-w-md bg-white p-8 sm:p-10 rounded-lg border-t-[6px] border-[#7E3F55] shadow-[0_2px_4px_rgba(106,52,71,0.05),0_30px_60px_rgba(106,52,71,0.14)] text-center relative">
        <button
          onClick={onCancel}
          className="absolute top-4 right-4 flex items-center gap-1 text-[#2B2724] font-bold text-base bg-[#F4E9ED] hover:bg-[#E9D3DB] px-4 py-2.5 rounded-full transition-colors z-20"
        >
          <ChevronRight size={22} aria-hidden="true" />
          חזרה
        </button>

        <div className="relative z-10 mt-2">
          <img
            src="/img/club/rivka.jpg"
            alt="רבקה הולצברג"
            width="880"
            height="1100"
            className="w-24 h-24 mx-auto mb-4 rounded-full object-cover object-[center_20%] ring-4 ring-[#F4E9ED]"
          />

          <h1 className="text-3xl font-bold text-[#1F4A3A] mb-2">ברוכה הבאה</h1>
          {knownMember ? (
            <div className="bg-[#F4E9ED] text-[#6A3447] text-[15px] font-bold px-4 py-3 rounded-2xl mb-6 leading-[1.7]">
              נראה שאת כבר מנויה במועדון!<br />
              התחברי עם הסיסמה שלך (מספר הטלפון) כדי להיכנס לצפייה מלאה.
            </div>
          ) : (
            <p className="text-[#4A433E] text-[17px] mb-6 font-medium leading-[1.8]">
              {pendingTutorial ? 'התחברי כדי לגשת להדרכה' : mode === 'code' ? 'נשלח לך קוד קצר למייל, ואת בפנים' : 'היכנסי עם המייל ומספר הטלפון שלך'}
            </p>
          )}

          {mode === 'code' ? (
            <div className="space-y-5 text-right">
              {!codeSentTo ? (
                <>
                  <div>
                    <label htmlFor="code-email" className="block text-base font-bold text-[#2B2724] mb-2 px-1">כתובת המייל שלך</label>
                    <div className="relative">
                      <input
                        id="code-email"
                        type="email"
                        autoComplete="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); sendCode() } }}
                        placeholder="name@example.com"
                        className="w-full p-4 pr-12 bg-[#FFFFFF] border border-gray-300 rounded-2xl outline-none focus:ring-2 focus:ring-[#A0627A] transition-all text-[#2B2724] text-[17px]"
                        disabled={sending}
                      />
                      <div className="absolute right-4 top-1/2 -translate-y-1/2"><Mail size={20} className="text-gray-500" /></div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={sendCode}
                    disabled={sending || !emailInput.trim()}
                    className="w-full bg-[#7E3F55] hover:-translate-y-0.5 disabled:bg-gray-300 disabled:cursor-not-allowed text-white py-4 rounded-full font-bold text-lg shadow-[0_4px_0_rgba(0,0,0,0.18)] transition-all flex items-center justify-center gap-2"
                  >
                    {sending ? <><Loader size={20} className="animate-spin text-white" /> שולחת...</> : 'שלחי לי קוד כניסה למייל'}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-[17px] text-[#2B2724] leading-[1.7] text-center">
                    אם המייל הזה רשום אצלנו, נשלח אליו עכשיו קוד בן 6 ספרות:<br /><b dir="ltr">{codeSentTo}</b><br />
                    <span className="text-[15px] text-[#4A433E]">לא רואה אותו? כדאי להציץ בקידומי מכירות ובספאם, או לבדוק אם נרשמת עם מייל אחר.</span>
                  </p>
                  {isMock && mockCode && (
                    <div className="bg-[#FFF6D6] border border-[#E6C766] text-[#5A4A10] text-[15px] p-3 rounded-xl text-center">
                      סביבת בדיקות בלבד: הקוד שנשלח לתיבה המדומה הוא <b dir="ltr">{mockCode}</b>
                    </div>
                  )}
                  <label htmlFor="login-code" className="sr-only">הקוד מהמייל</label>
                  <input
                    id="login-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    dir="ltr"
                    maxLength={6}
                    value={codeInput}
                    onChange={(e) => submitCode(e.target.value)}
                    placeholder="______"
                    className="w-full p-4 text-center tracking-[0.6em] font-bold text-3xl bg-white border-2 border-[#A0627A]/60 rounded-2xl outline-none focus:ring-2 focus:ring-[#A0627A]"
                    disabled={isLoading}
                  />
                  <label className="flex items-center gap-3 text-[16px] text-[#2B2724] cursor-pointer select-none">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="w-6 h-6 accent-[#7E3F55]" />
                    זה המכשיר האישי שלי, להישאר מחוברת
                  </label>
                  {isLoading && <p className="text-center text-[#7E3F55] font-bold flex items-center justify-center gap-2"><Loader size={18} className="animate-spin" /> נכנסת...</p>}
                  <div className="flex flex-col items-center gap-1">
                    <button type="button" onClick={sendCode} disabled={cooldown > 0 || sending} className="text-[#7E3F55] font-bold underline underline-offset-4 py-2 disabled:text-gray-400 disabled:no-underline">
                      {cooldown > 0 ? `אפשר לבקש קוד חדש בעוד ${cooldown} שניות` : 'הקוד לא הגיע? שלחי לי קוד חדש'}
                    </button>
                    <button type="button" onClick={() => { setCodeSentTo(''); setCodeInput(''); if (clearError) clearError() }} className="text-[#4A433E] text-[15px] underline underline-offset-4 py-1">
                      להקליד מייל אחר
                    </button>
                  </div>
                </>
              )}
              {(codeMsg || error) && (
                <div role="alert" className="bg-red-50 text-red-700 text-base font-medium p-3 rounded-xl border border-red-100 text-center">{codeMsg || error}</div>
              )}
              <button type="button" onClick={() => { setMode('phone'); if (clearError) clearError() }} className="w-full text-[#1F4A3A] text-[16px] font-bold underline underline-offset-4 py-2">
                מעדיפה להיכנס עם מספר הטלפון
              </button>
            </div>
          ) : (
            <>
          <form onSubmit={handleSubmit} className="space-y-5 text-right">
            <div>
              <label htmlFor="login-email" className="block text-base font-bold text-[#2B2724] mb-2 px-1">כתובת מייל</label>
              <div className="relative">
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full p-4 pr-12 bg-[#FFFFFF] border border-gray-300 rounded-2xl outline-none focus:ring-2 focus:ring-[#A0627A] transition-all text-[#2B2724] text-[17px]"
                  required
                  disabled={isLoading}
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2">
                  <Mail size={20} className="text-gray-500" />
                </div>
              </div>
              <div className="flex gap-2 mt-2 justify-start px-1" dir="ltr">
                {['@gmail.com', '@yahoo.com'].map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => handleEmailAppend(domain)}
                    className="text-[15px] font-medium bg-gray-100 hover:bg-[#A0627A]/20 hover:text-[#7E3F55] text-[#4A433E] px-3.5 py-2.5 rounded-lg transition-colors"
                  >
                    {domain}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-base font-bold text-[#2B2724] mb-1 px-1">סיסמה</label>
              <p id="login-password-hint" className="text-[15px] text-[#4A433E] mb-2 px-1">הסיסמה היא מספר הטלפון שלך</p>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  inputMode="tel"
                  autoComplete="current-password"
                  aria-describedby="login-password-hint"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="05XXXXXXXX"
                  className="w-full p-4 pr-12 pl-20 bg-[#FFFFFF] border border-gray-300 rounded-2xl outline-none focus:ring-2 focus:ring-[#A0627A] transition-all text-[#2B2724] text-[17px]"
                  required
                  disabled={isLoading}
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2">
                  <KeyRound size={20} className="text-gray-500" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-[15px] font-bold text-[#7E3F55] px-3 py-2 rounded-lg hover:bg-[#F4E9ED]"
                >
                  {showPassword ? 'הסתרה' : 'הצגה'}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-3 mt-1 text-[16px] text-[#2B2724] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="w-6 h-6 accent-[#7E3F55]"
              />
              זה המכשיר האישי שלי, להישאר מחוברת
            </label>

            {error && (
              <div role="alert" className="bg-red-50 text-red-700 text-base font-medium p-3 rounded-xl border border-red-100 text-center mt-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-[#7E3F55] hover:-translate-y-0.5 disabled:bg-gray-300 disabled:shadow-none disabled:cursor-not-allowed text-white py-4 rounded-full font-bold text-lg shadow-[0_4px_0_rgba(0,0,0,0.18)] transition-all flex items-center justify-center gap-2 mt-4"
            >
              {isLoading ? (
                <>
                  <Loader size={20} className="animate-spin text-white" /> מתחברת...
                </>
              ) : (
                'התחברי למרחב ההדרכות'
              )}
            </button>
          </form>
              {codeEnabled && (
                <button type="button" onClick={() => { setMode('code'); if (clearError) clearError() }} className="w-full mt-3 text-[#1F4A3A] text-[16px] font-bold underline underline-offset-4 py-2">
                  להיכנס עם קוד למייל, בלי סיסמה
                </button>
              )}
            </>
          )}

          <a
            href={helpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex items-center justify-center gap-2 w-full text-[#1F4A3A] font-bold text-base underline underline-offset-4 py-2"
          >
            <MessageCircle size={20} aria-hidden="true" />
            זקוקה לעזרה בכניסה? כתבי לי בוואטסאפ
          </a>

          <div className="mt-6 pt-6 border-t border-gray-100 text-center">
            <p className="text-[#4A433E] text-base mb-3 font-bold">
              {pendingTutorial ? 'עדיין לא רכשת את ההדרכה?' : 'עדיין לא חברה במועדון?'}
            </p>
            <a
              href={pendingTutorial ? purchaseUrl : '/join?src=club-login'}
              target={pendingTutorial ? '_blank' : undefined}
              rel={pendingTutorial ? 'noopener noreferrer' : undefined}
              className="inline-flex items-center justify-center gap-2 bg-white text-[#7E3F55] border border-[#A0627A]/50 hover:bg-[#A0627A]/10 font-bold py-3 px-6 rounded-full transition-all w-full"
            >
              <Sparkles size={18} aria-hidden="true" />
              {pendingTutorial ? 'לפרטים והרשמה' : 'להכיר את המועדון'}
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
