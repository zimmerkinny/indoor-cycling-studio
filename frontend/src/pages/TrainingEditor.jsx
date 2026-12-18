import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import TimelineChart from '../components/TimelineChart.jsx'
import WaveformPlayer from '../components/WaveformPlayer.jsx'
import {
  ZONES,
  fmtMMSS,
  parseMMSS,
  totalDuration,
  zoneBreakdown,
  zoneColor,
  zoneName,
} from '../zones.js'

/* ---------- small helpers ---------- */

function clampNum(v, lo, hi) {
  if (!isFinite(v)) return lo
  return Math.min(hi, Math.max(lo, v))
}

function DurationInput({ valueSec, onChange }) {
  const [text, setText] = useState(fmtMMSS(valueSec))
  useEffect(() => {
    setText(fmtMMSS(valueSec))
  }, [valueSec])
  return (
    <input
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const s = parseMMSS(e.target.value)
        if (s != null && s > 0) onChange(s)
      }}
      onBlur={() => setText(fmtMMSS(valueSec))}
      placeholder="mm:ss"
      className="w-28 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm tabular focus:outline-none focus:border-sky-500"
    />
  )
}

function PowerField({ label, value, onChange }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-slate-400">{label}</span>
        <span className="text-xs tabular font-semibold" style={{ color: zoneColor(value) }}>
          {Math.round(value)}% · {zoneName(value)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={20}
          max={160}
          step={1}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="flex-1 accent-sky-500"
        />
        <input
          type="number"
          min={1}
          max={250}
          value={value}
          onChange={(e) => onChange(clampNum(parseFloat(e.target.value), 1, 250))}
          className="w-16 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-sm tabular focus:outline-none focus:border-sky-500"
        />
      </div>
    </div>
  )
}

/* ---------- editor ---------- */

export default function TrainingEditor() {
  const { id } = useParams()

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [mainAudioId, setMainAudioId] = useState(null)
  const [blocks, setBlocks] = useState([])
  const [selected, setSelected] = useState(0)
  const [media, setMedia] = useState([])

  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [playheadPct, setPlayheadPct] = useState(null)

  const uidRef = useRef(1)
  const nextUid = () => `n${uidRef.current++}`
  const audioInputRef = useRef(null)
  const videoInputRef = useRef(null)

  /* ---------- load ---------- */
  useEffect(() => {
    Promise.all([api.getTraining(id), api.listMedia()])
      .then(([t, mediaList]) => {
        setName(t.name)
        setDescription(t.description || '')
        setMainAudioId(t.main_audio_id)
        setBlocks(t.blocks.map((b) => ({ ...b, uid: `s${b.id}` })))
        setMedia(mediaList)
        setSelected(0)
      })
      .catch((e) => setLoadError(e.message || String(e)))
      .finally(() => setLoading(false))
  }, [id])

  /* ---------- toast auto-hide ---------- */
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  /* ---------- warn on unsaved changes ---------- */
  useEffect(() => {
    const h = (e) => {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const markDirty = () => setDirty(true)

  /* ---------- derived ---------- */
  const total = useMemo(() => totalDuration(blocks), [blocks])
  const breakdown = useMemo(() => zoneBreakdown(blocks), [blocks])
  const audios = media.filter((m) => m.kind === 'audio')
  const videos = media.filter((m) => m.kind === 'video')
  const cur = blocks[selected] ?? null

  /* ---------- block ops ---------- */
  const updateBlock = (idx, patch) => {
    setBlocks((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
    markDirty()
  }

  const addBlock = () => {
    setBlocks((prev) => [
      ...prev,
      {
        uid: nextUid(),
        label: '',
        duration_sec: 60,
        power_start: 70,
        power_end: 70,
        cadence: 85,
        video_id: null,
      },
    ])
    setSelected(blocks.length)
    markDirty()
  }

  const removeBlock = (idx) => {
    setBlocks((prev) => {
      const next = prev.filter((_, i) => i !== idx)
      setSelected((s) => Math.min(s, Math.max(0, next.length - 1)))
      return next
    })
    markDirty()
  }

  const moveBlock = (idx, dir) => {
    setBlocks((prev) => {
      const j = idx + dir
      if (j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[idx], next[j]] = [next[j], next[idx]]
      setSelected(j)
      return next
    })
    markDirty()
  }

  /* ---------- media ops ---------- */
  const onAudioFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const m = await api.uploadMedia(file)
      setMedia((prev) => [...prev, m])
      setMainAudioId(m.id)
      markDirty()
      setToast({ msg: `Wgrano audio: ${m.name}` })
    } catch (err) {
      setToast({ msg: `Błąd wgrywania: ${err.message}`, error: true })
    }
  }

  const onVideoFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const m = await api.uploadMedia(file)
      setMedia((prev) => [...prev, m])
      setToast({ msg: `Wgrano wideo: ${m.name}` })
    } catch (err) {
      setToast({ msg: `Błąd wgrywania: ${err.message}`, error: true })
    }
  }

  const removeMedia = async (m) => {
    if (!confirm(`Usunąć „${m.name}" z dysku?`)) return
    try {
      await api.deleteMedia(m.id)
      setMedia((prev) => prev.filter((x) => x.id !== m.id))
      if (mainAudioId === m.id) setMainAudioId(null)
      setBlocks((prev) =>
        prev.map((b) => (b.video_id === m.id ? { ...b, video_id: null } : b)),
      )
      markDirty()
    } catch (err) {
      setToast({ msg: err.message, error: true })
    }
  }

  /* ---------- save ---------- */
  const save = async () => {
    setSaving(true)
    try {
      const payload = {
        name: name.trim() || 'Bez nazwy',
        description,
        main_audio_id: mainAudioId,
        blocks: blocks.map(({ uid, ...rest }) => rest),
      }
      const t = await api.saveTraining(id, payload)
      setName(t.name)
      setDescription(t.description || '')
      setMainAudioId(t.main_audio_id)
      setBlocks(t.blocks.map((b) => ({ ...b, uid: `s${b.id}` })))
      setSelected((s) => Math.min(s, Math.max(0, t.blocks.length - 1)))
      setDirty(false)
      setToast({ msg: 'Trening zapisany ✓' })
    } catch (err) {
      setToast({ msg: `Błąd zapisu: ${err.message}`, error: true })
    } finally {
      setSaving(false)
    }
  }

  /* ---------- render ---------- */
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500">Ładowanie…</div>
  }
  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-slate-300">
          <div className="text-xl font-bold mb-2">Nie znaleziono treningu</div>
          <div className="text-slate-500 mb-6">{loadError}</div>
          <Link to="/admin" className="text-sky-400 hover:text-sky-300">← Panel trenera</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen text-slate-100 pb-16">
      {/* header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-4">
          <Link to="/admin" className="text-slate-400 hover:text-white text-sm shrink-0">
            ← Treningi
          </Link>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              markDirty()
            }}
            placeholder="Nazwa treningu"
            className="flex-1 min-w-0 bg-transparent text-xl font-bold outline-none placeholder-slate-600 focus:text-sky-200"
          />
          {dirty && <span className="text-amber-400 text-xs shrink-0">● niezapisane zmiany</span>}
          <button
            onClick={() => window.open(`/play/${id}`, '_blank', 'noopener')}
            className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm font-medium"
            title="Otwórz ekran rzutnika w nowej karcie"
          >
            🖥 Tryb rzutnika
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="shrink-0 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 px-6 py-2 text-sm font-bold text-black transition"
          >
            {saving ? 'ZAPISYWANIE…' : 'ZAPISZ'}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* zone summary */}
        <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-slate-800 bg-slate-900/60 px-5 py-4">
          <div>
            <div className="text-3xl font-black tabular leading-none">{fmtMMSS(total)}</div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 mt-1">łącznie</div>
          </div>
          <div className="h-10 w-px bg-slate-800 hidden sm:block" />
          <div className="flex flex-wrap gap-2">
            {breakdown.map((z) => (
              <div
                key={z.zone}
                className="flex items-center gap-2 rounded-lg bg-slate-800/70 px-3 py-1.5 text-sm"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: ZONES[z.zone].color }}
                />
                <span className="text-slate-300">{ZONES[z.zone].name}</span>
                <span className="tabular font-semibold">{fmtMMSS(z.sec)}</span>
                <span className="text-slate-500 tabular">({z.pct.toFixed(1)}%)</span>
              </div>
            ))}
            {breakdown.length === 0 && (
              <span className="text-slate-500 text-sm self-center">
                Dodaj bloki, aby zobaczyć podział na strefy mocy.
              </span>
            )}
          </div>
        </section>

        {/* timeline */}
        <section>
          <TimelineChart
            blocks={blocks}
            selected={selected}
            onSelect={setSelected}
            playheadPct={playheadPct}
          />
        </section>

        {/* blocks list + editor */}
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/60 self-start">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-400">
                Bloki ({blocks.length})
              </h2>
              <button
                onClick={addBlock}
                className="rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-sm font-bold text-white transition"
              >
                + BLOK
              </button>
            </div>
            <div className="max-h-[430px] overflow-y-auto thin-scroll p-2 space-y-1">
              {blocks.map((b, i) => {
                const avg = (b.power_start + b.power_end) / 2
                return (
                  <div
                    key={b.uid}
                    onClick={() => setSelected(i)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 cursor-pointer text-sm transition ${
                      selected === i
                        ? 'bg-slate-800 ring-1 ring-sky-500/60'
                        : 'hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ background: zoneColor(avg) }}
                    />
                    <span className="w-5 text-slate-500 tabular text-xs shrink-0">{i + 1}</span>
                    <span className="flex-1 truncate">{b.label || `Blok ${i + 1}`}</span>
                    <span className="tabular text-slate-400 text-xs shrink-0">
                      {fmtMMSS(b.duration_sec)}
                    </span>
                    <span className="tabular text-slate-400 text-xs shrink-0">
                      {Math.round(b.power_start)}–{Math.round(b.power_end)}%
                    </span>
                    <span className="tabular text-slate-500 text-xs w-14 text-right shrink-0">
                      {b.cadence ? `${b.cadence} rpm` : '—'}
                    </span>
                    {b.video_id && (
                      <span className="shrink-0" title="Blok ma wideo w tle">
                        🎬
                      </span>
                    )}
                    <div
                      className="flex gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => moveBlock(i, -1)}
                        disabled={i === 0}
                        className="px-1 text-slate-500 hover:text-white disabled:opacity-30"
                        title="W górę"
                      >
                        ↑
                      </button>
                      <button
                        onClick={() => moveBlock(i, 1)}
                        disabled={i === blocks.length - 1}
                        className="px-1 text-slate-500 hover:text-white disabled:opacity-30"
                        title="W dół"
                      >
                        ↓
                      </button>
                      <button
                        onClick={() => removeBlock(i)}
                        className="px-1 text-slate-500 hover:text-red-400"
                        title="Usuń blok"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )
              })}
              {blocks.length === 0 && (
                <div className="text-slate-600 text-sm text-center py-6">
                  Brak bloków — kliknij „+ BLOK”.
                </div>
              )}
            </div>
          </div>

          {/* selected block form */}
          <div className="lg:col-span-3">
            {cur ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-400">
                    Blok {selected + 1}
                    {cur.label ? ` — ${cur.label}` : ''}
                  </h2>
                  <button
                    onClick={() => removeBlock(selected)}
                    className="text-red-400 hover:text-red-300 text-sm"
                  >
                    Usuń blok
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="sm:col-span-2 block">
                    <span className="text-xs text-slate-400 block mb-1">Etykieta</span>
                    <input
                      value={cur.label}
                      onChange={(e) => updateBlock(selected, { label: e.target.value })}
                      placeholder="np. Rozgrzewka, Próg 3×8 min…"
                      className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-sky-500"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs text-slate-400 block mb-1">Czas trwania (mm:ss)</span>
                    <DurationInput
                      valueSec={cur.duration_sec}
                      onChange={(s) => updateBlock(selected, { duration_sec: s })}
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs text-slate-400 block mb-1">Kadencja (RPM, 0 = brak)</span>
                    <input
                      type="number"
                      min={0}
                      max={220}
                      value={cur.cadence}
                      onChange={(e) =>
                        updateBlock(selected, {
                          cadence: clampNum(parseInt(e.target.value, 10) || 0, 0, 220),
                        })
                      }
                      className="w-28 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm tabular focus:outline-none focus:border-sky-500"
                    />
                  </label>

                  <PowerField
                    label="Moc początkowa (% FTP)"
                    value={cur.power_start}
                    onChange={(v) => updateBlock(selected, { power_start: v })}
                  />
                  <PowerField
                    label="Moc końcowa (% FTP)"
                    value={cur.power_end}
                    onChange={(v) => updateBlock(selected, { power_end: v })}
                  />

                  <label className="sm:col-span-2 block">
                    <span className="text-xs text-slate-400 block mb-1">
                      Wideo w tle (opcjonalnie)
                    </span>
                    <select
                      value={cur.video_id ?? ''}
                      onChange={(e) =>
                        updateBlock(selected, {
                          video_id: e.target.value ? parseInt(e.target.value, 10) : null,
                        })
                      }
                      className="w-full rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-sky-500"
                    >
                      <option value="">— brak (tło animowane) —</option>
                      {videos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="text-xs text-slate-500">
                  Rampa mocy: {Math.round(cur.power_start)}% → {Math.round(cur.power_end)}%{' '}
                  {cur.power_start !== cur.power_end
                    ? '(moc zmienia się liniowo w czasie bloku)'
                    : '(blok płaski)'}
                  . Wysokość i kolor słupka na osi czasu aktualizują się na żywo.
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-slate-500">
                Zaznacz blok na liście lub dodaj nowy przyciskiem „+ BLOK”.
              </div>
            )}
          </div>
        </section>

        {/* media */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-400 mb-4">
            Media
          </h2>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <span className="text-xs text-slate-400 block mb-1">
                Główna ścieżka audio (waveform + sterowanie czasem)
              </span>
              <div className="flex gap-2">
                <select
                  value={mainAudioId ?? ''}
                  onChange={(e) => {
                    setMainAudioId(e.target.value ? parseInt(e.target.value, 10) : null)
                    markDirty()
                  }}
                  className="flex-1 min-w-0 rounded-lg bg-slate-800 border border-slate-700 px-3 py-2 text-sm focus:outline-none focus:border-sky-500"
                >
                  <option value="">— brak —</option>
                  {audios.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => audioInputRef.current?.click()}
                  className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm"
                >
                  Wgraj audio
                </button>
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.ogg,.flac"
                className="hidden"
                onChange={onAudioFile}
              />
              <div className="text-xs text-slate-500 mt-2">
                Obsługiwane: MP3, WAV, M4A, OGG, FLAC
              </div>
            </div>

            <div>
              <span className="text-xs text-slate-400 block mb-1">Wideo (tło bloków)</span>
              <button
                onClick={() => videoInputRef.current?.click()}
                className="rounded-lg bg-slate-800 hover:bg-slate-700 px-3 py-2 text-sm"
              >
                + Wgraj wideo
              </button>
              <input
                ref={videoInputRef}
                type="file"
                accept=".mp4,.webm,.mov,.mkv,.m4v"
                className="hidden"
                onChange={onVideoFile}
              />
              <ul className="mt-3 space-y-1 max-h-40 overflow-y-auto thin-scroll">
                {videos.map((v) => (
                  <li key={v.id} className="flex items-center gap-2 text-sm text-slate-300">
                    <span className="truncate flex-1">🎬 {v.name}</span>
                    <span className="text-slate-500 text-xs tabular shrink-0">
                      {(v.size / 1048576).toFixed(1)} MB
                    </span>
                    <button
                      onClick={() => removeMedia(v)}
                      className="text-slate-500 hover:text-red-400 shrink-0"
                      title="Usuń plik"
                    >
                      ✕
                    </button>
                  </li>
                ))}
                {videos.length === 0 && (
                  <li className="text-slate-600 text-sm">Brak wgranego wideo.</li>
                )}
              </ul>
              <div className="text-xs text-slate-500 mt-2">
                Obsługiwane: MP4, WEBM, MOV, MKV
              </div>
            </div>
          </div>
        </section>

        {/* waveform */}
        <section>
          <h2 className="font-semibold text-sm uppercase tracking-wider text-slate-400 mb-3">
            Waveform
          </h2>
          <WaveformPlayer
            src={mainAudioId ? api.mediaUrl(mainAudioId) : null}
            onTime={(t, dur) => setPlayheadPct(dur > 0 ? (t / dur) * 100 : null)}
          />
        </section>
      </main>

      {/* toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${
            toast.error
              ? 'bg-red-600 text-white'
              : 'bg-emerald-600 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  )
}