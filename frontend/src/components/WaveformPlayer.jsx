import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import { fmtMMSS } from '../zones.js'

/**
 * Wavesurfer.js waveform with play/pause + time readout.
 * Reports the current time via onTime (used to move the chart playhead).
 */
export default function WaveformPlayer({ src, onTime }) {
  const containerRef = useRef(null)
  const wsRef = useRef(null)
  const onTimeRef = useRef(onTime)
  onTimeRef.current = onTime

  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [current, setCurrent] = useState(0)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!containerRef.current) return
    if (!src) {
      wsRef.current = null
      setDuration(0)
      setCurrent(0)
      setPlaying(false)
      return
    }
    setError(null)
    const ws = WaveSurfer.create({
      container: containerRef.current,
      url: src,
      height: 96,
      waveColor: '#475569',
      progressColor: '#38bdf8',
      cursorColor: '#f8fafc',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 2,
      normalize: true,
    })
    wsRef.current = ws
    ws.on('ready', () => setDuration(ws.getDuration()))
    ws.on('timeupdate', (t) => {
      setCurrent(t)
      onTimeRef.current?.(t, ws.getDuration())
    })
    ws.on('play', () => setPlaying(true))
    ws.on('pause', () => setPlaying(false))
    ws.on('finish', () => setPlaying(false))
    ws.on('error', (e) => setError(String(e?.message || e)))
    return () => {
      ws.destroy()
      wsRef.current = null
    }
  }, [src])

  if (!src) {
    return (
      <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-6 text-center text-slate-500">
        Brak głównej ścieżki audio — wgraj plik MP3/WAV poniżej, aby zobaczyć falę dźwiękową.
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => wsRef.current?.playPause()}
          className="w-10 h-10 shrink-0 rounded-full bg-sky-500 hover:bg-sky-400 text-white flex items-center justify-center text-sm"
          title={playing ? 'Pauza' : 'Odtwarzaj'}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <span className="tabular text-sm text-slate-300 w-14 text-right">
          {fmtMMSS(current)}
        </span>
        <div ref={containerRef} className="flex-1 min-w-0" />
        <span className="tabular text-sm text-slate-500 w-14">{fmtMMSS(duration)}</span>
      </div>
      {error && (
        <div className="mt-2 text-xs text-red-400">Błąd wczytywania audio: {error}</div>
      )}
    </div>
  )
}