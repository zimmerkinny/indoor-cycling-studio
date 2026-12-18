// Power zones (% FTP) + helpers shared by the editor and the player.

export const ZONES = [
  { name: 'Rozgrzewka / Cooldown', range: '< 55%', max: 55, color: '#38bdf8' },
  { name: 'Tlen / Baza', range: '55–75%', max: 75, color: '#4ade80' },
  { name: 'Tempo', range: '76–90%', max: 90, color: '#facc15' },
  { name: 'Próg', range: '91–105%', max: 105, color: '#fb923c' },
  { name: 'VO2Max / Sprint', range: '> 105%', max: Infinity, color: '#ef4444' },
]

export function zoneIndex(power) {
  if (power < 55) return 0
  if (power <= 75) return 1
  if (power <= 90) return 2
  if (power <= 105) return 3
  return 4
}

export function zoneColor(power) {
  return ZONES[zoneIndex(power)].color
}

export function zoneName(power) {
  return ZONES[zoneIndex(power)].name
}

export function clamp01(x) {
  return Math.min(1, Math.max(0, x))
}

/** Power at a normalized progress (0..1) inside a block (linear ramp). */
export function powerAt(block, progress) {
  const p = clamp01(progress)
  return block.power_start + (block.power_end - block.power_start) * p
}

/** Cumulative start time of each block: [0, d0, d0+d1, ...] */
export function blockStarts(blocks) {
  const starts = []
  let acc = 0
  for (const b of blocks) {
    starts.push(acc)
    acc += b.duration_sec
  }
  return starts
}

export function totalDuration(blocks) {
  return blocks.reduce((s, b) => s + b.duration_sec, 0)
}

export function blockAt(blocks, starts, t) {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (t >= starts[i]) return i
  }
  return 0
}

const ZONE_CROSSINGS = [55, 75, 90, 105]

/**
 * Split a block's time across zones, treating power as a linear ramp
 * (a ramp 60%->100% really crosses the Tempo/Próg boundary mid-block).
 * Returns [{ zone: index, sec }] with only non-empty segments, in time order.
 */
export function splitBlockByZones(block) {
  const dur = block.duration_sec
  const ps = block.power_start
  const pe = block.power_end
  if (dur <= 0) return []

  const fractions = []
  if (ps !== pe) {
    for (const boundary of ZONE_CROSSINGS) {
      const f = (boundary - ps) / (pe - ps)
      if (f > 0 && f < 1) fractions.push(f)
    }
  }
  fractions.sort((a, b) => a - b)

  const cuts = [0, ...fractions, 1]
  const segments = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const f0 = cuts[i]
    const f1 = cuts[i + 1]
    const midPower = ps + (pe - ps) * ((f0 + f1) / 2)
    const sec = (f1 - f0) * dur
    if (sec > 0.001) segments.push({ zone: zoneIndex(midPower), sec })
  }
  return segments
}

/**
 * Aggregate zone breakdown for the whole training.
 * Returns [{ zone, sec, pct }] for zones with time > 0, in zone order.
 */
export function zoneBreakdown(blocks) {
  const total = totalDuration(blocks)
  const secs = [0, 0, 0, 0, 0]
  for (const b of blocks) {
    for (const seg of splitBlockByZones(b)) {
      secs[seg.zone] += seg.sec
    }
  }
  return secs
    .map((sec, zone) => ({ zone, sec, pct: total > 0 ? (sec / total) * 100 : 0 }))
    .filter((z) => z.sec > 0.5)
}

/** "mm:ss" (or "h:mm:ss" over an hour). */
export function fmtMMSS(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0
  const s = Math.floor(sec % 60)
  const m = Math.floor((sec / 60) % 60)
  const h = Math.floor(sec / 3600)
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Parse "mm:ss" (or plain seconds) -> seconds, or null when invalid. */
export function parseMMSS(text) {
  const t = String(text).trim()
  if (/^\d+$/.test(t)) return parseInt(t, 10)
  const m = t.match(/^(\d{1,3}):([0-5]?\d)$/)
  if (!m) return null
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10)
}