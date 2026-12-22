import VimeoPlayer from '@vimeo/player'
import { trackEvent } from './trackEvent'

// Common player interface for the tutorial iframe, so the 5-minute trial gate and
// progress tracking work the same whether the video is on Vimeo or YouTube.
// Interface: pause() -> Promise, getCurrentTime() -> Promise<number>,
// on/off('play' | 'timeupdate', fn). 'timeupdate' handlers receive { seconds }.
// One adapter per iframe element (TutorialPage attaches from two effects).

const cache = new WeakMap()

let ytApiPromise = null
function loadYouTubeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT)
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev()
        resolve(window.YT)
      }
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.async = true
      document.head.appendChild(s)
    })
  }
  return ytApiPromise
}

function createYouTubeAdapter(iframe) {
  const handlers = { play: new Set(), timeupdate: new Set(), state: new Set() }
  let ytPlayer = null
  let tick = null

  const ready = loadYouTubeApi().then(
    (YT) =>
      new Promise((resolve) => {
        ytPlayer = new YT.Player(iframe, {
          events: {
            onReady: () => resolve(ytPlayer),
            // סרטון שלא נפתח (הוסר, פרטי, חסום להטמעה): נרשם בלי פרטים אישיים, כדי שבדיקת התקינות תתריע.
            onError: (e) => {
              const id = (String(iframe.src || '').match(/embed\/([\w-]{6,})/) || [])[1] || null
              trackEvent('video_error', { meta: { code: e?.data ?? null, video: id } })
            },
            onStateChange: (e) => {
              handlers.state.forEach((fn) => fn(e.data))
              if (e.data === YT.PlayerState.PLAYING) {
                handlers.play.forEach((fn) => fn())
                if (!tick) {
                  tick = setInterval(() => {
                    const seconds = ytPlayer.getCurrentTime?.() || 0
                    handlers.timeupdate.forEach((fn) => fn({ seconds }))
                  }, 1000)
                }
              } else if (tick) {
                clearInterval(tick)
                tick = null
              }
            },
          },
        })
      })
  )

  return {
    pause: () => ready.then((p) => p.pauseVideo()),
    play: () => ready.then((p) => p.playVideo()),
    seekTo: (sec) => ready.then((p) => p.seekTo(sec, true)),
    getCurrentTime: () => ready.then((p) => p.getCurrentTime() || 0),
    getDuration: () => ready.then((p) => p.getDuration() || 0),
    setPlaybackRate: (r) => ready.then((p) => p.setPlaybackRate(r)),
    // כתוביות אוטומטיות בעברית של יוטיוב (ASR). API לא מתועד אבל יציב שנים.
    setCaptions: (on) =>
      ready.then((p) => {
        if (on) {
          p.loadModule?.('captions')
          p.setOption?.('captions', 'track', { languageCode: 'iw' })
        } else {
          p.unloadModule?.('captions')
        }
      }),
    getState: () => ready.then((p) => p.getPlayerState()),
    on: (evt, fn) => handlers[evt]?.add(fn),
    off: (evt, fn) => handlers[evt]?.delete(fn),
  }
}

export function getVideoPlayer(iframe, kind) {
  let adapter = cache.get(iframe)
  if (!adapter) {
    adapter = kind === 'youtube' ? createYouTubeAdapter(iframe) : new VimeoPlayer(iframe)
    cache.set(iframe, adapter)
  }
  return adapter
}

export function buildVideoSrc(tutorial) {
  if (tutorial.youtubeId) {
    const params = new URLSearchParams({
      enablejsapi: '1',
      origin: window.location.origin,
      rel: '0', // related videos only from the same channel
      modestbranding: '1',
      playsinline: '1',
      hl: 'he',
      // הנגן של יוטיוב בלי כפתורים משלו — הכפתורים שלנו ב-YouTubeControls,
      // ושכבה שקופה מעליו חוסמת לחיצה על כותרת/לוגו/שיתוף של יוטיוב.
      controls: '0',
      disablekb: '1',
      fs: '0',
      iv_load_policy: '3',
      cc_load_policy: '0',
      cc_lang_pref: 'iw',
    })
    return {
      kind: 'youtube',
      src: `https://www.youtube-nocookie.com/embed/${tutorial.youtubeId}?${params}`,
    }
  }
  const id = tutorial.vimeoId?.toString().trim() || '76979871'
  const hash = tutorial.vimeoHash ? `h=${tutorial.vimeoHash.toString().trim()}&` : ''
  return {
    kind: 'vimeo',
    src: `https://player.vimeo.com/video/${id}?${hash}color=7E3F55&title=0&byline=0&portrait=0&badge=0&dnt=1&playsinline=1`,
  }
}
