import { useState, useCallback } from 'react'
import { SHEETS_URL, fallbackTutorialsData } from './constants'
import { YOUTUBE_BY_VIMEO } from './lib/youtubeMap'

// מזהה יוטיוב מקישור (watch?v=, youtu.be/, embed/, shorts/, live/) או מזהה בן 11 תווים.
// מספר בלבד = וימאו, לא יוטיוב.
function extractYoutubeId(raw) {
  const s = String(raw || '').trim()
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)
  if (m) return m[1]
  return /^[\w-]{11}$/.test(s) && !/^\d+$/.test(s) ? s : null
}

// מפרק את עמודת הקבצים לרשימה. תומך בכמה קבצים/תמונות לשיעור, כל אחד בשורה נפרדת (או מופרד ב-;),
// בפורמט "כותרת | קישור" (או רק קישור). שומר תאימות לאחור לעמודת "שם הקובץ להורדה" הישנה.
// תומך גם בעמודה "כותרת הקובץ | קישור" (השם בפועל בגיליון "ניהול הדרכות") — ובכל כותרת עמודה
// אחרת שמכילה גם "קובץ" וגם "קישור", כדי לא להישבר משינוי רווחים/ניסוח קטן בגיליון.
function parseFiles(tutorial) {
  const filesKey = Object.keys(tutorial).find((k) => k.includes('קובץ') && k.includes('קישור'))
  const raw =
    tutorial.files ||
    tutorial['קבצים'] ||
    tutorial['קבצים להורדה'] ||
    tutorial['חומרים להורדה'] ||
    tutorial['כותרת הקובץ | קישור'] ||
    (filesKey ? tutorial[filesKey] : '') ||
    ''
  const list = String(raw)
    .split(/[\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((entry) => {
      const parts = entry.split('|').map((p) => p.trim())
      return parts.length >= 2
        ? { title: parts[0], url: parts.slice(1).join('|') }
        : { title: '', url: parts[0] }
    })
    .filter((f) => f.url)

  // תאימות לאחור: קובץ יחיד בעמודה הישנה
  const legacyUrl = tutorial.pdfUrl || tutorial.pdfurl || tutorial['שם הקובץ להורדה']
  if (list.length === 0 && legacyUrl) {
    list.push({ title: tutorial.pdfTitle || tutorial.pdftitle || 'קובץ מצורף', url: legacyUrl })
  }
  return list.map((f) => ({ title: f.title || 'קובץ מצורף', url: f.url }))
}

function parseCatalog(rawCatalog) {
  const catalog = rawCatalog.map((item) => {
    const clean = {}
    for (let key in item) {
      if (key) clean[key.trim()] = item[key]
    }
    return clean
  })

  const categoriesMap = {
    'personal-growth': {
      id: 'personal-growth',
      title: 'תודעה ושינוי מבפנים',
      description: 'כאן תמצאי כלים שיעזרו לך ליצור שינוי אמיתי – מבפנים החוצה.',
      tutorials: [],
    },
    health: {
      id: 'health',
      title: 'גוף בריא ואורח חיים מאוזן',
      description: 'ידע פרקטי לאורח חיים בריא, מזין ומאוזן.',
      tutorials: [],
    },
  }

  catalog.forEach((tutorial) => {
    const rawVideo = String(
      tutorial.vimeoId || tutorial.vimeoid || tutorial['קישור להדרכה בוימאו'] || ''
    ).trim()

    // יוטיוב (לא רשום) — מחליף את וימאו (המנוי בוימאו הסתיים, 12.2026).
    // הדרכות קיימות: מיפוי לפי מזהה וימאו ב-src/lib/youtubeMap.js (הגיליון לא השתנה).
    // הדרכה חדשה: מדביקים קישור יוטיוב באותה עמודה בגיליון ("קישור להדרכה בוימאו"),
    // כי סקריפט הגיליון מעביר רק עמודות מוכרות. מזהה וימאו = ספרות בלבד.
    let finalVimeoId = rawVideo || '76979871'
    if (finalVimeoId.includes('vimeo.com')) {
      finalVimeoId = finalVimeoId.split('/').pop().split('?')[0]
    }
    const youtubeId =
      extractYoutubeId(tutorial.youtubeId || tutorial.youtubeid || tutorial['קישור ליוטיוב']) ||
      extractYoutubeId(rawVideo) ||
      YOUTUBE_BY_VIMEO[finalVimeoId] ||
      null

    let rawCat = String(
      tutorial.categoryLabel ||
        tutorial.categorylabel ||
        tutorial.categoryId ||
        tutorial.categoryid ||
        ''
    )
      .trim()
      .toLowerCase()

    let catId = 'personal-growth'
    if (rawCat.includes('health') || rawCat.includes('בריאות')) catId = 'health'
    else if (rawCat.includes('personal') || rawCat.includes('תודעה') || rawCat.includes('נפש'))
      catId = 'personal-growth'
    else if (rawCat !== '') catId = rawCat

    const formatted = {
      ...tutorial,
      id: Number(tutorial.id || tutorial.Id || tutorial.ID || tutorial['מס הדרכה בינבוים']),
      categoryId: catId,
      title: tutorial.title ? String(tutorial.title) : tutorial['שם הדרכה'] || 'הדרכה ללא שם',
      description: tutorial.description || tutorial['תיאור קצר'] || '',
      vimeoId: finalVimeoId,
      youtubeId,
      vimeoHash: tutorial.vimeoHash || tutorial.vimeohash || null,
      imageUrl: tutorial.imageUrl || tutorial.imageurl || tutorial['לינק לתמונה'] || null,
      pdfUrl: tutorial.pdfUrl || tutorial.pdfurl || tutorial['שם הקובץ להורדה'] || null,
      pdfTitle: tutorial.pdfTitle || tutorial.pdftitle || 'קובץ מצורף',
      files: parseFiles(tutorial), // כמה קבצים לשיעור (מעמודת "קבצים" בגיליון)
      landingPageUrl:
        tutorial.landingPageUrl || tutorial.landingpageurl || tutorial['דף נחיתה רלוונטי'] || null,
      recommendedOrder:
        tutorial.recommendedOrder || tutorial.recommendedorder || tutorial['סדרת התחלה']
          ? Number(
              tutorial.recommendedOrder || tutorial.recommendedorder || tutorial['סדרת התחלה']
            )
          : null,
      // שלב במסע (1-4) — עמודת גיליון "שלב", נערכת ידנית על ידי רבקה בלי deploy.
      stage:
        tutorial.stage || tutorial['שלב'] ? Number(tutorial.stage || tutorial['שלב']) : null,
      // משך ההדרכה בדקות — עמודת גיליון "משך", ידנית (לא נשלף מ-Vimeo).
      duration: tutorial.duration || tutorial['משך'] || null,
      // תאריך הוספה — עמודת גיליון "תאריך הוספה", מזין את מודול "חדש במועדון".
      createdAt: tutorial.createdAt || tutorial.createdat || tutorial['תאריך הוספה'] || null,
      // האם ההדרכה מפורסמת — עמודה אופציונלית "isPublished"; ריק = מפורסמת כברירת מחדל.
      isPublished:
        String(tutorial.isPublished ?? tutorial.ispublished ?? tutorial['פורסם'] ?? '').trim().toLowerCase() === 'false'
          ? false
          : true,
    }

    if (categoriesMap[catId]) {
      categoriesMap[catId].tutorials.push(formatted)
    } else {
      categoriesMap[catId] = {
        id: catId,
        title: tutorial.categoryTitle || tutorial.categorytitle || 'הדרכות נוספות',
        description: '',
        tutorials: [formatted],
      }
    }
  })

  const finalCategories = Object.values(categoriesMap).filter((cat) => cat.tutorials.length > 0)

  // אזהרה קבועה (גם בפרודקשן) נגד מזהי הדרכה כפולים/חסרים — ראו CLAUDE.md.
  // רץ תמיד, לא רק ב-dev, כדי שהבאג יהיה ניתן לאבחון מקונסול גם מצילום מסך שרבקה שולחת.
  const seenById = {}
  finalCategories.forEach((cat) => {
    cat.tutorials.forEach((t) => {
      const key = String(t.id)
      if (!t.id || isNaN(t.id)) {
        console.error(`⚠️ מזהה הדרכה חסר/לא תקין: "${t.title}" (id=${t.id})`)
        return
      }
      if (seenById[key]) {
        console.error(`⚠️ מזהה הדרכה כפול (id=${key}): "${seenById[key]}" וגם "${t.title}"`)
      } else {
        seenById[key] = t.title
      }
    })
  })

  return finalCategories
}

export function useCatalog() {
  const [tutorialsData, setTutorialsData] = useState([])
  const [catalogLoading, setCatalogLoading] = useState(true)

  const fetchCatalog = useCallback(async () => {
    const cached = localStorage.getItem('cached_catalog_v4')
    if (cached) {
      setTutorialsData(JSON.parse(cached))
      setCatalogLoading(false)
    }

    try {
      const response = await fetch(SHEETS_URL, { redirect: 'follow' })
      const raw = await response.json()

      if (!raw || raw.length === 0) {
        if (!cached) setTutorialsData(fallbackTutorialsData)
        setCatalogLoading(false)
        return
      }

      const finalData = parseCatalog(raw)
      localStorage.setItem('cached_catalog_v4', JSON.stringify(finalData))
      setTutorialsData(finalData)
    } catch (err) {
      console.log('שגיאה במשיכת קטלוג. משתמש במטמון.', err)
      if (!cached) setTutorialsData(fallbackTutorialsData)
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  return { tutorialsData, setTutorialsData, catalogLoading, fetchCatalog }
}
