import { fmtMMSS, totalDuration, zoneColor } from '../zones.js'

const GRID_LINES = [55, 75, 90, 105]

/**
 * Interactive block timeline: bar height = power, color = zone,
 * gradient when the block is a ramp. Click selects a block.
 */
export default function TimelineChart({ blocks, selected, onSelect, playheadPct }) {
  const total = totalDuration(blocks)
  const maxPower = Math.max(
    120,
    ...blocks.flatMap((b) => [b.power_start, b.power_end]),
  )
  const scaleMax = Math.ceil((maxPower + 10) / 10) * 10

  if (!blocks.length) {
    return (
      <div className="h-64 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 flex items-center justify-center text-slate-500">
        Brak bloków — dodaj pierwszy przyciskiem „+ BLOK”.
      </div>
    )
  }

  return (
    <div>
      <div className="relative h-64 rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        {/* zone grid lines */}
        {GRID_LINES.map((v) => (
          <div
            key={v}
            className="absolute inset-x-0 border-t border-dashed border-slate-700/50"
            style={{ bottom: `${(v / scaleMax) * 100}%` }}
          >
            <span className="absolute left-1.5 -top-3.5 text-[9px] text-slate-500 tabular">
              {v}%
            </span>
          </div>
        ))}

        {/* bars */}
        <div className="absolute inset-x-2 top-2 bottom-2 flex items-end gap-1">
          {blocks.map((b, i) => {
            const avg = (b.power_start + b.power_end) / 2
            const hPct = Math.max(4, (avg / scaleMax) * 100)
            const background =
              b.power_start === b.power_end
                ? zoneColor(avg)
                : `linear-gradient(to top, ${zoneColor(b.power_start)}, ${zoneColor(b.power_end)})`
            return (
              <button
                key={i}
                type="button"
                onClick={() => onSelect(i)}
                title={`${b.label || `Blok ${i + 1}`} · ${fmtMMSS(b.duration_sec)} · ${b.power_start}–${b.power_end}% · ${b.cadence || '—'} rpm`}
                style={{
                  flexGrow: b.duration_sec,
                  flexBasis: 0,
                  height: `${hPct}%`,
                  background,
                }}
                className={`relative rounded-t-md transition-opacity ${
                  selected === i
                    ? 'ring-2 ring-white opacity-100'
                    : 'opacity-85 hover:opacity-100'
                }`}
              />
            )
          })}

          {/* playhead synced with the waveform */}
          {playheadPct != null && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/90 pointer-events-none"
              style={{ left: `${playheadPct}%` }}
            />
          )}
        </div>
      </div>

      {/* duration labels aligned with the bars */}
      <div className="mt-1 flex gap-1 px-2">
        {blocks.map((b, i) => (
          <div
            key={i}
            style={{ flexGrow: b.duration_sec, flexBasis: 0 }}
            className="text-center text-[10px] text-slate-500 truncate tabular"
          >
            {fmtMMSS(b.duration_sec)}
          </div>
        ))}
      </div>

      <div className="mt-1 text-right text-[11px] text-slate-500 tabular">
       łącznie: {fmtMMSS(total)}
      </div>
    </div>
  )
}