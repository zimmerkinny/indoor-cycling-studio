import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { fmtMMSS } from '../zones.js'

function ZoneBadge({ pct, color }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ background: `${color}22`, color }}
    >
      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
      {pct}%
    </span>
  )
}

export default function AdminList() {
  const [trainings, setTrainings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [newName, setNewName] = useState('')
  const navigate = useNavigate()

  const load = () => {
    setLoading(true)
    api
      .listTrainings()
      .then(setTrainings)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
  }, [])

  const create = async (e) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    try {
      const t = await api.createTraining(name)
      navigate(`/admin/${t.id}`)
    } catch (err) {
      setError(err.message)
    }
  }

  const remove = async (id) => {
    if (!confirm('Usunąć ten trening wraz z jego blokami?')) return
    try {
      await api.deleteTraining(id)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="min-h-full text-slate-100">
      <div className="max-w-5xl mx-auto px-6 py-10">
        <header className="flex items-end justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              <span className="text-sky-400">Indoor</span> Cycling Studio
            </h1>
            <p className="text-slate-400 mt-1">Panel trenera — zarządzaj treningami i blokami mocy.</p>
          </div>
          <Link
            to="/play"
            className="text-sm text-slate-400 hover:text-sky-300"
          >
            Ekran rzutnika →
          </Link>
        </header>

        <form onSubmit={create} className="flex gap-2 mb-8">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nazwa nowego treningu, np. „Próg 3×8 min”"
            className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            className="rounded-lg bg-sky-500 hover:bg-sky-400 px-5 py-2.5 text-sm font-semibold text-white transition"
          >
            + Nowy trening
          </button>
        </form>

        {error && (
          <div className="mb-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-slate-500">Ładowanie treningów…</div>
        ) : trainings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">
            Brak treningów. Utwórz pierwszy powyżej.
          </div>
        ) : (
          <div className="grid gap-4">
            {trainings.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 hover:border-slate-700 transition"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/${t.id}`}
                      className="text-lg font-semibold text-slate-100 hover:text-sky-300 truncate block"
                    >
                      {t.name}
                    </Link>
                    <div className="text-sm text-slate-400 mt-1">
                      {t.block_count} {t.block_count === 1 ? 'blok' : 'bloków'} ·{' '}
                      <span className="tabular">{fmtMMSS(t.total_duration_sec)}</span> łącznie
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      to={`/admin/${t.id}`}
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 px-4 py-2 text-sm font-medium"
                    >
                      Edytuj
                    </Link>
                    <button
                      onClick={() => window.open(`/play/${t.id}`, '_blank')}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold"
                    >
                      ▶ Tryb rzutnika
                    </button>
                    <button
                      onClick={() => remove(t.id)}
                      className="rounded-lg bg-slate-800 hover:bg-red-600 px-3 py-2 text-sm text-slate-300 hover:text-white"
                      title="Usuń"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}