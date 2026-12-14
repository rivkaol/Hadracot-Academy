import { useMemo } from 'react'
import { PlayCircle, CheckCircle, Lock } from 'lucide-react'
import { flattenTutorials } from '../lib/catalogHelpers'
import { buildShelves } from '../lib/series'
import { trackEvent } from '../lib/trackEvent'
import { pricingConfig } from '../pricing'

// Home for a single-lesson purchaser (viewerState === 'purchaser').
// Top: the lesson(s) she bought, one click to watch. Bottom: a quiet taste of the club
// (a few real lessons, one join button) instead of a wall of blurred locked cards.
// Copy here is a DRAFT for Rivka to rewrite.

// Picks club lessons she doesn't own: first the parts that come right after hers in the same
// series/shelf (src/lib/series.js), then the rest of that shelf, then the other shelves in order.
// (Sheet categories are all 'personal-growth', so shelves are the real grouping.)
function pickClubTaste(tutorialsData, ownedIds, count = 4) {
  const { series, health, other } = buildShelves(tutorialsData)
  const shelves = [...series, health, other]
  const ordered = []
  const add = (t) => { if (!ordered.includes(t)) ordered.push(t) }
  const ownedShelves = shelves.filter((sh) => sh.tutorials.some((t) => ownedIds.includes(t.id)))
  ownedShelves.forEach((sh) => {
    const lastOwned = Math.max(...sh.tutorials.map((t, i) => (ownedIds.includes(t.id) ? i : -1)))
    sh.tutorials.slice(lastOwned + 1).forEach(add)
  })
  ownedShelves.forEach((sh) => sh.tutorials.forEach(add))
  shelves.forEach((sh) => sh.tutorials.forEach(add))
  const candidates = ordered.filter((t) => !ownedIds.includes(t.id) && t.imageUrl)
  const notOwnedTotal = flattenTutorials(tutorialsData).filter((t) => !ownedIds.includes(t.id)).length
  return { picks: candidates.slice(0, count), moreCount: notOwnedTotal }
}

// Shared quiet "what else is in the club" block, used on the home and at the end of a lesson.
export function ClubTaste({ tutorialsData, ownedIds, email, from, title, subtitle }) {
  const { picks, moreCount } = useMemo(() => pickClubTaste(tutorialsData, ownedIds), [tutorialsData, ownedIds])
  if (picks.length === 0) return null

  return (
    <section className="bg-[#EEF3EF] rounded-[2rem] px-5 py-10 md:px-10 md:py-14 text-right">
      <h2 className="text-2xl md:text-3xl font-extrabold text-[#1F4A3A] mb-3 leading-snug">{title}</h2>
      {subtitle && <p className="text-[#4A433E] text-lg leading-[1.8] mb-8 max-w-2xl">{subtitle}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-8">
        {picks.map((t) => (
          <div key={t.id} className="bg-white rounded-2xl overflow-hidden border border-[#E9D3DB]">
            <div className="relative aspect-[4/3]">
              <img src={t.imageUrl} alt="" className="w-full h-full object-cover" />
              <span className="absolute top-2 left-2 bg-white/90 text-[#A0627A] rounded-full p-1.5" title="במועדון">
                <Lock size={13} />
              </span>
            </div>
            <div className="p-4">
              <h3 className="font-bold text-[#1F4A3A] text-[17px] leading-snug mb-1.5">{t.title}</h3>
              <p className="text-[#4A433E] text-[16px] leading-relaxed line-clamp-3">{t.clubHook || t.description}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
        <a
          href={pricingConfig.membershipCheckoutUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackEvent('checkout_click', { email, meta: { from } })}
          className="bg-[#1F4A3A] text-white px-8 py-3.5 rounded-full font-bold hover:bg-[#173A2D] transition-colors"
        >
          להצטרפות למועדון
        </a>
        {moreCount > picks.length && (
          <span className="text-[#4A433E] text-[16px]">ובמועדון עוד {moreCount} הדרכות, כולן פתוחות לחברות</span>
        )}
      </div>
    </section>
  )
}

export default function PurchaserHome({
  tutorialsData,
  accessibleTutorialIds,
  completedTutorials,
  userName,
  userEmail,
  onSelectTutorial,
}) {
  const owned = useMemo(
    () => flattenTutorials(tutorialsData).filter((t) => accessibleTutorialIds.includes(t.id)),
    [tutorialsData, accessibleTutorialIds]
  )

  return (
    <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-10 md:py-14 space-y-14">
      {/* 1. Her lesson(s) */}
      <section className="text-right">
        <p className="text-[#A0627A] font-bold mb-2">{userName ? `שלום ${userName}` : 'שלום'}</p>
        <h1 className="text-3xl md:text-4xl font-extrabold text-[#1F4A3A] mb-8">
          {owned.length > 1 ? 'ההדרכות שלך' : 'ההדרכה שלך'}
        </h1>

        <div className={`grid gap-6 ${owned.length > 1 ? 'md:grid-cols-2' : ''}`}>
          {owned.map((t) => {
            const done = completedTutorials.includes(t.id)
            return (
              <button
                key={t.id}
                onClick={() => onSelectTutorial(t)}
                className={`group text-right bg-white rounded-[2rem] overflow-hidden border border-gray-100 shadow-[0_18px_40px_rgba(74,61,54,.10)] hover:-translate-y-0.5 transition-all ${owned.length === 1 ? 'md:grid md:grid-cols-[1.3fr_1fr] w-full' : ''}`}
              >
                <div className="relative aspect-video md:aspect-auto md:min-h-[260px] bg-[#E9D3DB]">
                  {t.imageUrl && <img src={t.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/10 group-hover:bg-black/20 transition-colors">
                    <PlayCircle size={64} className="text-white drop-shadow-lg" />
                  </div>
                </div>
                <div className="p-6 md:p-8 flex flex-col justify-center">
                  <h2 className="text-xl md:text-2xl font-extrabold text-[#1F4A3A] mb-3 leading-snug">{t.title}</h2>
                  {t.description && <p className="text-[#4A433E] leading-[1.8] mb-6">{t.description}</p>}
                  <span className="inline-flex items-center gap-2 self-start bg-gradient-to-br from-[#A0627A] to-[#A0627A] text-white font-bold px-7 py-3 rounded-full">
                    {done ? <CheckCircle size={20} /> : <PlayCircle size={20} />}
                    {done ? 'לצפייה חוזרת' : 'לצפייה בהדרכה'}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* 2. Quiet taste of the club */}
      <ClubTaste
        tutorialsData={tutorialsData}
        ownedIds={accessibleTutorialIds}
        email={userEmail}
        from="purchaserHome"
        title="ההדרכה שקנית היא חלק ממועדון שלם"
        subtitle="אם הנושא דיבר אלייך, אלה עוד כמה הדרכות שמחכות שם."
      />
    </main>
  )
}
