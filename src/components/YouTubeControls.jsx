import { useEffect, useRef, useState, useCallback } from 'react'
import { Play, Pause, Captions, Maximize, Minimize, RotateCcw, RotateCw } from 'lucide-react'
import { getVideoPlayer } from '../lib/videoPlayer'

// Our own controls over the YouTube iframe (which runs with controls=0).
// A transparent layer covers the whole video, so clicks never reach YouTube's
// title link, logo, share button or right-click menu ("copy video URL").
// The video id is still in the page source; this stops casual copying, not a determined viewer.
// Rendered by TutorialPage only for YouTube lessons. z-index stays below the trial gate (z-30).

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
// speed/captions remembered between lessons during the visit
const PREFS_KEY = 'yt_player_prefs'
function readPrefs() {
  try {
    return { speed: 1, captions: false, ...JSON.parse(sessionStorage.getItem(PREFS_KEY) || '{}') }
  } catch {
    return { speed: 1, captions: false }
  }
}
function savePrefs(patch) {
  try {
    sessionStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }))
  } catch { /* private mode */ }
}
const YT_PLAYING = 1
const YT_BUFFERING = 3
const YT_ENDED = 0

function fmt(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

export default function YouTubeControls({ iframeRef, containerRef, videoKey, poster, title }) {
  const [started, setStarted] = useState(false)
  const [letThrough, setLetThrough] = useState(false) // fallback: first tap goes to YouTube itself
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState(() => readPrefs().speed)
  const [speedOpen, setSpeedOpen] = useState(false)
  const [captions, setCaptions] = useState(() => readPrefs().captions)
  const [barVisible, setBarVisible] = useState(true)
  const [isFull, setIsFull] = useState(false)
  const [seeking, setSeeking] = useState(null)
  const hideTimer = useRef(null)
  const playerRef = useRef(null)
  const canFullscreen = typeof document !== 'undefined' && !!document.fullscreenEnabled

  // TutorialPage remounts this component per lesson (key), so state starts fresh.
  useEffect(() => {
    if (!iframeRef.current) return
    const p = getVideoPlayer(iframeRef.current, 'youtube')
    playerRef.current = p
    let alive = true

    const onState = (st) => {
      if (!alive) return
      const isPlaying = st === YT_PLAYING || st === YT_BUFFERING
      setPlaying(isPlaying)
      if (isPlaying) {
        setStarted(true)
        setLetThrough(false)
        p.getDuration().then((d) => alive && d && setDuration(d))
      }
      if (st === YT_ENDED) setBarVisible(true)
    }
    p.on('state', onState)
    const tick = setInterval(() => {
      p.getCurrentTime().then((t) => alive && setTime(t)).catch(() => {})
    }, 500)
    return () => {
      alive = false
      clearInterval(tick)
      p.off('state', onState)
    }
  }, [iframeRef, videoKey])

  // apply remembered speed/captions once the lesson starts
  useEffect(() => {
    if (!started || !playerRef.current) return
    playerRef.current.setPlaybackRate(speed)
    playerRef.current.setCaptions(captions)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, videoKey])

  useEffect(() => {
    const onFs = () => setIsFull(document.fullscreenElement === containerRef.current)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [containerRef])

  const pokeBar = useCallback(() => {
    setBarVisible(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setBarVisible(false), 2800)
  }, [])
  useEffect(() => () => clearTimeout(hideTimer.current), [])

  const play = () => {
    const p = playerRef.current
    if (!p) return
    p.play()
    // phones sometimes refuse play() from outside the iframe — then let the
    // first tap go straight to YouTube's own play button.
    if (!started) {
      setTimeout(() => {
        p.getState().then((st) => {
          if (st !== YT_PLAYING && st !== YT_BUFFERING) setLetThrough(true)
        })
      }, 1500)
    }
  }
  const toggle = () => {
    if (playing) playerRef.current?.pause()
    else play()
    pokeBar()
  }
  const skip = (delta) => {
    const t = Math.min(Math.max(0, time + delta), duration || time + delta)
    playerRef.current?.seekTo(t)
    setTime(t)
    pokeBar()
  }
  const chooseSpeed = (r) => {
    setSpeed(r)
    savePrefs({ speed: r })
    setSpeedOpen(false)
    playerRef.current?.setPlaybackRate(r)
    pokeBar()
  }
  const toggleCaptions = () => {
    const next = !captions
    setCaptions(next)
    savePrefs({ captions: next })
    playerRef.current?.setCaptions(next)
    pokeBar()
  }
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else containerRef.current?.requestFullscreen?.()
  }
  const onKey = (e) => {
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault()
      toggle()
    } else if (e.key === 'ArrowLeft') skip(-10)
    else if (e.key === 'ArrowRight') skip(10)
    else if (e.key === 'f' && canFullscreen) toggleFull()
  }

  const shown = barVisible || !playing
  const progress = duration ? ((seeking ?? time) / duration) * 100 : 0
  const btn =
    'w-10 h-10 inline-flex items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'

  return (
    <>
      {/* Blocks YouTube's title/channel bar at the top even when taps pass through */}
      <div className="absolute top-0 left-0 right-0 h-16 z-10" onContextMenu={(e) => e.preventDefault()} />

      {/* Click layer over the whole video */}
      {!letThrough && (
        <div
          className="absolute inset-0 z-10 outline-none"
          role="button"
          tabIndex={0}
          aria-label={playing ? 'השהיית ההדרכה' : 'ניגון ההדרכה'}
          onClick={toggle}
          onDoubleClick={() => canFullscreen && toggleFull()}
          onContextMenu={(e) => e.preventDefault()}
          onMouseMove={pokeBar}
          onTouchStart={pokeBar}
          onKeyDown={onKey}
        />
      )}

      {/* Before the first play: our own cover, so YouTube's title and logo don't show */}
      {!started && !letThrough && (
        <div className="absolute inset-0 z-[11] pointer-events-none bg-black">
          {poster && <img src={poster} alt="" className="w-full h-full object-cover opacity-80" />}
        </div>
      )}

      {/* Paused or not started: dim layer + big play button (hides YouTube's pause screen) */}
      {!playing && !letThrough && (
        <div className="absolute inset-0 z-[12] pointer-events-none flex items-center justify-center bg-black/35">
          <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#7E3F55]/90 text-white flex items-center justify-center shadow-lg">
            <Play size={34} fill="currentColor" className="ml-1" />
          </span>
          {!started && title && (
            <span className="sr-only">{`ניגון: ${title}`}</span>
          )}
        </div>
      )}

      {/* Control bar */}
      {started && (
        <div
          dir="ltr"
          className={`absolute left-0 right-0 bottom-0 z-[13] px-2 sm:px-3 pb-2 pt-8 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-300 ${
            shown ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onMouseMove={pokeBar}
          onContextMenu={(e) => e.preventDefault()}
        >
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={1}
            value={Math.min(seeking ?? time, duration || 0)}
            onChange={(e) => setSeeking(Number(e.target.value))}
            onPointerUp={(e) => {
              const v = Number(e.currentTarget.value)
              playerRef.current?.seekTo(v)
              setTime(v)
              setSeeking(null)
            }}
            onKeyUp={() => {
              if (seeking == null) return
              playerRef.current?.seekTo(seeking)
              setTime(seeking)
              setSeeking(null)
            }}
            aria-label="מיקום בהדרכה"
            className="w-full h-1.5 cursor-pointer appearance-none rounded-full accent-[#E8B4C0]"
            style={{
              background: `linear-gradient(to right, #E8B4C0 ${progress}%, rgba(255,255,255,0.3) ${progress}%)`,
            }}
          />
          <div className="flex items-center gap-1 mt-1 text-white">
            <button type="button" className={btn} onClick={toggle} aria-label={playing ? 'השהיה' : 'ניגון'}>
              {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button type="button" className={btn} onClick={() => skip(-10)} aria-label="10 שניות אחורה">
              <RotateCcw size={19} />
            </button>
            <button type="button" className={btn} onClick={() => skip(10)} aria-label="10 שניות קדימה">
              <RotateCw size={19} />
            </button>
            <span className="text-xs sm:text-sm tabular-nums ml-1 select-none whitespace-nowrap">
              {fmt(seeking ?? time)} / {fmt(duration)}
            </span>

            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                className={`${btn} ${captions ? 'bg-white/25' : ''}`}
                onClick={toggleCaptions}
                aria-pressed={captions}
                aria-label="כתוביות"
                title="כתוביות"
              >
                <Captions size={22} />
              </button>
              <div className="relative">
                <button
                  type="button"
                  className={`${btn} w-auto px-3 text-sm font-bold`}
                  onClick={() => setSpeedOpen((o) => !o)}
                  aria-expanded={speedOpen}
                  aria-label="מהירות ניגון"
                  title="מהירות"
                >
                  {speed}x
                </button>
                {speedOpen && (
                  <div className="absolute bottom-12 right-0 bg-black/90 rounded-xl py-1 min-w-[84px] shadow-lg" role="menu">
                    {SPEEDS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        role="menuitemradio"
                        aria-checked={r === speed}
                        onClick={() => chooseSpeed(r)}
                        className={`block w-full px-4 py-1.5 text-sm text-right hover:bg-white/15 ${
                          r === speed ? 'text-[#E8B4C0] font-bold' : 'text-white'
                        }`}
                      >
                        {r === 1 ? 'רגיל' : `${r}x`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {canFullscreen && (
                <button type="button" className={btn} onClick={toggleFull} aria-label={isFull ? 'יציאה ממסך מלא' : 'מסך מלא'}>
                  {isFull ? <Minimize size={20} /> : <Maximize size={20} />}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
