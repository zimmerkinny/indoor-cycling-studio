import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import {
  blockAt,
  blockStarts,
  clamp01,
  fmtMMSS,
  powerAt,
  totalDuration,
  zoneColor,
  zoneName,
} from '../zones.js'

/* ---------- mini profile (right side of the HUD) ---------- */
function MiniMap({ blocks, total, time, currentIdx }) {
  const scaleMax =
    Math.max(120, ...blocks.flatMap((b) => [b.power_start, b.power_end])) + 10
  const progressPct = total > 0 ? clamp01(time / total) * 100 : 0

  return (
    <div className="w-[340px] xl:w-[420px]">
      <div className="relative h-16">
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {blocks.map((b, i) => {
            const avg = (b.power_start + b.power_end) / 2
            const h = 22 + (avg / scaleMax) * 78
            return (
              <div
                key={i}
                style={{
                  flexGrow: b.duration_sec,
                  flexBasis: 0,
                  height: `${h}%`,
                  background: zoneColor(avg),
                }}
                className={`rounded-[3px] ${i === currentIdx ? 'ring-2 ring-white' : ''}`}
              />
            )
          })}
        </div>
        {/* dim the already-passed part */}
        <div
          className="absolute inset-y-0 left-0 bg-black/70 pointer-events-none"
          style={{ width: `${progressPct}%` }}
        />
        {/* moving marker */}
        <div
          className="absolute -inset-y-1 w-[3px] bg-white rounded-full pointer-events-none shadow-[0_0_6px_rgba(255,255,255,0.9)]"
          style={{ left: `calc(${progressPct}% - 1px)` }}
        />
      </div>
      <div className="mt-1 text-right text-[10px] tracking-[0.3em] text-white/40">
        PROFIL TRENINGU
      </div>
    </div>
  )
}

/* ---------- animated fallback background (no video for this block) ---------- */
function FallbackBackground() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <div
        className="bg-drift absolute -inset-[20%]"
        style={{
          background:
            'radial-gradient(ellipse at 30% 40%, rgba(56,189,248,0.16), transparent 55%), radial-gradient(ellipse at 72% 62%, rgba(239,68,68,0.13), transparent 50%), radial-gradient(ellipse at 50% 92%, rgba(74,222,128,0.10), transparent 55%)',
        }}
      />
      <div
        className="bg-pulse-slow absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(148,163,184,0.09), transparent 62%)',
        }}
      />
    </div>
  )
}

/* ---------- main player ---------- */
export default function Player() {
  const { id } = useParams()
  const [training, setTraining] = useState(null)
  const [loadError, setLoadError] = useState(null)

  const [started, setStarted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [finished, setFinished] = useState(false)
  const [time, setTime] = useState(0)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [volume, setVolume] = useState(0.9)
  const [failedVideos, setFailedVideos] = useState({})

  const audioRef = useRef(null)
  const videoRefs = useRef({})
  const virtualTimeRef = useRef(0)
  const rafRef = useRef(0)
  const hideTimerRef = useRef(0)

  const blocks = training?.blocks ?? []
  const hasAudio = Boolean(training?.main_audio_id)
  const total = useMemo(() => totalDuration(blocks), [blocks])
  const starts = useMemo(() => blockStarts(blocks), [blocks])

  /* live mirrors for event handlers that must not re-register every frame */
  const stateRef = useRef({ time: 0, playing: false, total: 0, started: false })
  stateRef.current = { time, playing, total, started }
  const actionsRef = useRef({})

  /* ---------- load ---------- */
  useEffect(() => {
    api
      .getTraining(id)
      .then(setTraining)
      .catch((e) => setLoadError(e.message || String(e)))
  }, [id])

  /* ---------- master clock (audio-driven, virtual clock fallback) ---------- */
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now) => {
      const a = audioRef.current
      if (a && hasAudio) {
        setTime(a.currentTime)
      } else {
        virtualTimeRef.current += (now - last) / 1000
        setTime(virtualTimeRef.current)
      }
      last = now
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [playing, hasAudio])

  /* ---------- end of training ---------- */
  useEffect(() => {
    if (!playing || total <= 0 || time < total) return
    setPlaying(false)
    setFinished(true)
    audioRef.current?.pause()
    Object.values(videoRefs.current).forEach((v) => v && v.pause())
  }, [time, playing, total])

  /* ---------- derived position ---------- */
  const currentIdx = blocks.length
    ? Math.min(blockAt(blocks, starts, Math.min(time, Math.max(total - 0.001, 0))), blocks.length - 1)
    : 0
  const cur = blocks[currentIdx]
  const blockStart = starts[currentIdx] ?? 0
  const progressInBlock = cur ? clamp01((time - blockStart) / cur.duration_sec) : 0
  const power = cur ? powerAt(cur, progressInBlock) : 0
  const countdown = cur ? Math.max(0, blockStart + cur.duration_sec - time) : 0
  const remaining = Math.max(0, total - time)

  /* ---------- video layer: current + next block (preload ahead) ---------- */
  const mounted = new Set()
  if (cur?.video_id && !failedVideos[currentIdx]) mounted.add(currentIdx)
  const next = blocks[currentIdx + 1]
  if (next?.video_id && !failedVideos[currentIdx + 1]) mounted.add(currentIdx + 1)

  useEffect(() => {
    if (!playing) return
    const el = videoRefs.current[currentIdx]
    if (el) el.play().catch(() => {})
  }, [currentIdx, playing])

  const pauseVideos = () =>
    Object.values(videoRefs.current).forEach((v) => v && v.pause())

  /* ---------- transport ---------- */
  const seekTo = useCallback((t) => {
    const max = Math.max(stateRef.current.total, 1)
    const nt = Math.min(Math.max(0, t), max)
    virtualTimeRef.current = nt
    setTime(nt)
    setFinished(nt >= max - 0.05 ? false : finished)
    const a = audioRef.current
    if (a && hasAudio && isFinite(a.duration)) {
      a.currentTime = Math.min(nt, a.duration)
    }
  }, [hasAudio, finished])

  const togglePlay = useCallback(() => {
    const s = stateRef.current
    if (!s.started) {
      start()
      return
    }
    if (s.playing) {
      audioRef.current?.pause()
      setPlaying(false)
      pauseVideos()
    } else {
      if (s.time >= s.total - 0.05) {
        seekTo(0)
        setFinished(false)
      }
      audioRef.current?.play().catch(() => {})
      setPlaying(true)
    }
  }, [seekTo])

  const start = useCallback(async () => {
    setStarted(true)
    setFinished(false)
    try {
      await document.documentElement.requestFullscreen?.()
    } catch {
      /* fullscreen is best-effort */
    }
    const a = audioRef.current
    if (a && hasAudio) {
      a.currentTime = 0
      try {
        await a.play()
      } catch {
        /* if the browser still refuses, the user can press play */
      }
    }
    virtualTimeRef.current = 0
    setTime(0)
    setPlaying(true)
  }, [hasAudio])

  const restart = useCallback(() => {
    setFinished(false)
    seekTo(0)
    audioRef.current?.play().catch(() => {})
    setPlaying(true)
  }, [seekTo])

  const changeVolume = useCallback((d) => {
    setVolume((v) => {
      const nv = Math.min(1, Math.max(0, v + d))
      if (audioRef.current) audioRef.current.volume = nv
      return nv
    })
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  actionsRef.current = { togglePlay, seekTo, changeVolume, toggleFullscreen, restart }

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e) => {
      const s = stateRef.current
      if (!s.started) return
      const h = actionsRef.current
      if (e.code === 'Space') {
        e.preventDefault()
        h.togglePlay()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        h.seekTo(s.time - 10)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        h.seekTo(s.time + 10)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        h.changeVolume(0.05)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        h.changeVolume(-0.05)
      } else if (e.key.toLowerCase() === 'f') {
        h.toggleFullscreen()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /* ---------- auto-hide controls ---------- */
  const poke = useCallback(() => {
    setControlsVisible(true)
    clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 2600)
  }, [])

  useEffect(() => {
    if (!started) return
    poke()
    return () => clearTimeout(hideTimerRef.current)
  }, [started, poke])

  /* ---------- volume sync ---------- */
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  /* ---------- render ---------- */
  if (loadError) {
    return (
      <div className="fixed inset-0 bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-2xl font-bold mb-2">Nie udało się wczytać treningu</div>
          <div className="text-white/60 mb-6">{loadError}</div>
          <Link to="/admin" className="text-sky-400 hover:text-sky-300">← Panel trenera</Link>
        </div>
      </div>
    )
  }

  if (!training) {
    return <div className="fixed inset-0 bg-black text-white/50 flex items-center justify-center">Ładowanie…</div>
  }

  const showFallbackBg = !cur?.video_id || failedVideos[currentIdx] || !started

  return (
    <div
      className={`fixed inset-0 bg-black text-white overflow-hidden select-none ${
        controlsVisible || !started ? '' : 'cursor-none'
      }`}
      onMouseMove={started ? poke : undefined}
      onTouchStart={started ? poke : undefined}
    >
      {/* background video layers (current + preloaded next) */}
      {!showFallbackBg &&
        blocks.map((b, i) => {
          if (!b.video_id || failedVideos[i] || !mounted.has(i)) return null
          return (
            <video
              key={`${b.video_id}-${i}`}
              ref={(el) => {
                videoRefs.current[i] = el
              }}
              src={api.mediaUrl(b.video_id)}
              muted
              loop
              playsInline
              preload="auto"
              onError={() => setFailedVideos((f) => ({ ...f, [i]: true }))}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${
                i === currentIdx ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )
        })}

      {showFallbackBg && <FallbackBackground />}

      {/* main audio track */}
      {hasAudio && (
        <audio
          ref={audioRef}
          src={api.mediaUrl(training.main_audio_id)}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false)
            if (total > 0) setFinished(true)
          }}
        />
      )}

      {/* ---------- HUD ---------- */}
      <div className="absolute inset-0 pointer-events-none">
        {/* top bar */}
        <div className="absolute top-0 inset-x-0 flex items-start justify-between gap-6 px-8 pt-7">
          {/* left: HOLD FOR */}
          <div className="min-w-[230px]">
            <div className="text-[11px] tracking-[0.35em] text-white/50">HOLD FOR</div>
            <div className="text-7xl font-black tabular leading-none mt-1.5">
              {fmtMMSS(countdown)}
            </div>
            <div className="mt-2.5 flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: zoneColor(power) }}
              />
              <span className="text-sm text-white/75 truncate max-w-[180px]">
                {cur?.label || `Blok ${currentIdx + 1}`}
              </span>
              <span
                className="text-[10px] uppercase tracking-wider font-semibold"
                style={{ color: zoneColor(power) }}
              >
                {zoneName(power)}
              </span>
            </div>
          </div>

          {/* center: targets */}
          <div className="flex items-start gap-16 pt-1">
            <div className="text-center">
              <div className="text-8xl font-black tabular leading-none">
                {cur?.cadence ? cur.cadence : '—'}
              </div>
              <div className="mt-3 text-[11px] tracking-[0.35em] text-white/50">
                CADENCJA · RPM
              </div>
            </div>
            <div className="text-center">
              <div
                className="text-8xl font-black tabular leading-none"
                style={{ color: zoneColor(power) }}
              >
                {Math.round(power)}
                <span className="text-4xl align-top">%</span>
              </div>
              <div className="mt-3 text-[11px] tracking-[0.35em] text-white/50">
                MOC · % FTP
              </div>
            </div>
          </div>

          {/* right: mini profile */}
          <div className="min-w-[230px] flex justify-end">
            <MiniMap blocks={blocks} total={total} time={time} currentIdx={currentIdx} />
          </div>
        </div>

        {/* bottom corners */}
        <div className="absolute bottom-7 left-9">
          <div className="text-[11px] tracking-[0.35em] text-white/50">ELAPSED</div>
          <div className="text-3xl font-bold tabular text-white/90">{fmtMMSS(time)}</div>
        </div>
        <div className="absolute bottom-7 right-9 text-right">
          <div className="text-[11px] tracking-[0.35em] text-white/50">REMAINING</div>
          <div className="text-3xl font-bold tabular text-white/90">{fmtMMSS(remaining)}</div>
        </div>
      </div>

      {/* ---------- hidden control panel ---------- */}
      <div
        className={`absolute inset-x-0 bottom-0 transition-opacity duration-300 ${
          controlsVisible && started && !finished ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="bg-gradient-to-t from-black/90 via-black/55 to-transparent px-8 pb-5 pt-16 pointer-events-auto">
          <div className="flex items-center gap-4">
            <button
              onClick={togglePlay}
              className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center text-lg shrink-0 hover:scale-105 transition"
              title="Play / Pauza (spacja)"
            >
              {playing ? '❚❚' : '▶'}
            </button>
            <span className="tabular text-white/85 text-sm w-16 text-right">
              {fmtMMSS(time)}
            </span>
            <input
              type="range"
              className="seek flex-1"
              min={0}
              max={Math.max(total, 1)}
              step={0.1}
              value={Math.min(time, total)}
              onChange={(e) => seekTo(parseFloat(e.target.value))}
            />
            <span className="tabular text-white/50 text-sm w-16">{fmtMMSS(total)}</span>
            <button
              onClick={toggleFullscreen}
              className="text-white/60 hover:text-white text-xl px-2"
              title="Pełny ekran (F)"
            >
              ⛶
            </button>
          </div>
          <div className="mt-2.5 text-center text-[11px] text-white/35 tracking-wider">
            SPACJA — play/pauza · ←/→ — ±10 s · ↑/↓ — głośność · F — pełny ekran
          </div>
        </div>
      </div>

      {/* ---------- start overlay ---------- */}
      {!started && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85">
          <div className="text-center px-8">
            <div className="text-sm tracking-[0.4em] text-white/50 mb-4">TRYB RZUTNIKA</div>
            <h1 className="text-4xl font-black mb-10">{training.name}</h1>
            <button
              onClick={start}
              className="px-12 py-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black text-2xl font-bold transition hover:scale-105"
            >
              ▶ START
            </button>
            <div className="mt-8 text-white/40 text-sm">
              Kliknij, aby wystartować: audio + wideo + pełny ekran
            </div>
            {!hasAudio && (
              <div className="mt-4 text-amber-400/90 text-sm">
                Uwaga: trening nie ma głównej ścieżki audio — czas popłynie z wewnętrznego zegara.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------- finish overlay ---------- */}
      {finished && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85">
          <div className="text-center">
            <div className="text-6xl font-black mb-8">KONIEC 💪</div>
            <div className="flex gap-4 justify-center">
              <button
                onClick={restart}
                className="px-8 py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-lg font-bold"
              >
                ↻ Powtórz
              </button>
              <Link
                to="/admin"
                className="px-8 py-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-lg font-medium"
              >
                Panel trenera
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}