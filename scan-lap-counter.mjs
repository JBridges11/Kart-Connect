import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
const byteLen = buf.length
const STRIDE = 16

function readU64(off) {
  const hi = view.getUint32(off, false)
  const lo = view.getUint32(off + 4, false)
  return hi * 4294967296 + lo
}

console.log(`File size: ${byteLen} bytes`)

// First, find GPS lat block so we know the GPS timestamps for cross-validation
let latOff = null, gpsCount = 0
for (let f64 = 8; f64 + 8 <= byteLen; f64 += 2) {
  const lat0 = view.getFloat64(f64, false)
  if (!isFinite(lat0) || lat0 < 40 || lat0 > 50) continue
  let count = 0, prevLat = lat0
  for (let j = f64; j + 8 <= byteLen; j += STRIDE) {
    const lat = view.getFloat64(j, false)
    if (!isFinite(lat) || lat < 38 || lat > 52 || Math.abs(lat - prevLat) > 0.02) break
    prevLat = lat; count++
    if (count + (byteLen - j) / STRIDE < 500) break
  }
  if (count < 500) continue
  latOff = f64 - 8; gpsCount = count
  break
}
console.log(`GPS lat block: latOff=${latOff}, count=${gpsCount}`)

const gpsStartTs = readU64(latOff) / 1e9
const gpsEndTs = readU64(latOff + (gpsCount - 1) * STRIDE) / 1e9
console.log(`GPS time range: ${gpsStartTs.toFixed(3)}s to ${gpsEndTs.toFixed(3)}s (${(gpsEndTs - gpsStartTs).toFixed(1)}s)`)
const sessionDuration = gpsEndTs - gpsStartTs
const roughLaps = Math.round(sessionDuration / 62)  // ~62s laps at Viterbo
console.log(`Rough lap count estimate: ${roughLaps}`)

// ── STRATEGY 1: scan for a "lap number" channel ──────────────────────────────
// Float64 values that are sequential integers: 1.0, 1.0, ..., 2.0, 2.0, ..., etc.
// The transition timestamps are the S/F crossings.
console.log('\n=== SCAN: lap number channel (integers 1..N, monotonically increasing) ===')

let found1 = null
const scanLimit = Math.min(byteLen - STRIDE, 2_000_000)

for (let f64 = 8; f64 <= scanLimit; f64 += 2) {
  const v0 = view.getFloat64(f64, false)
  if (v0 !== 1.0) continue  // must start exactly at 1.0

  // How long does it hold at 1.0?
  let run1 = 0
  for (let k = 1; k < 2000 && f64 + k * STRIDE + 8 <= byteLen; k++) {
    if (view.getFloat64(f64 + k * STRIDE, false) !== 1.0) break
    run1++
  }
  if (run1 < 20) continue  // need at least 20 records at value 1.0 (2 seconds at 10Hz)

  // Now scan the full channel
  let prevVal = 1.0, bad = false
  const transitions = []  // { fromLap, toLap, timeS }

  for (let i = 1; f64 + i * STRIDE + 8 <= byteLen; i++) {
    const val = view.getFloat64(f64 + i * STRIDE, false)
    if (!isFinite(val)) { bad = true; break }
    if (val !== Math.floor(val) || val < 1 || val > 30) { bad = true; break }
    if (val < prevVal) { bad = true; break }
    if (val > prevVal) {
      const recOff = f64 + i * STRIDE - 8
      const timeS = readU64(recOff) / 1e9
      transitions.push({ from: prevVal, to: val, timeS })
      if (transitions.length > 25) break
    }
    prevVal = val
    if (val >= roughLaps + 3) break
  }

  if (bad || transitions.length < 2) continue

  // Validate: transitions must be lap-like intervals (25-400 seconds each)
  let valid = true
  for (let j = 1; j < transitions.length; j++) {
    const gap = transitions[j].timeS - transitions[j-1].timeS
    if (gap < 25 || gap > 400) { valid = false; break }
  }
  if (!valid) continue

  // Validate timestamps are within GPS session range (allow 60s margin)
  if (transitions[0].timeS < gpsStartTs - 60 || transitions[0].timeS > gpsEndTs + 60) continue

  found1 = { f64Pos: f64, run1, transitions }
  console.log(`  FOUND at f64=${f64} (recOff=${f64-8}), hold-at-1=${run1} records`)
  break
}

if (found1) {
  console.log(`  Transitions:`)
  found1.transitions.forEach(t => {
    console.log(`    Lap ${t.from}→${t.to}: timeS=${t.timeS.toFixed(6)}s`)
  })
  const gaps = found1.transitions.slice(1).map((t,i) => t.timeS - found1.transitions[i].timeS)
  console.log(`  Lap gaps: ${gaps.map(g=>g.toFixed(2)+'s').join(', ')}`)
} else {
  console.log('  Not found.')
}

// ── STRATEGY 2: scan for a "lap distance" channel (resets to 0 at each lap) ──
// A channel that increases then resets to ~0 at each lap boundary.
// Transitions = moments where value drops significantly (from >50m back to ~0).
console.log('\n=== SCAN: lap distance channel (value resets to ~0 at each S/F) ===')

let found2 = null
for (let f64 = 8; f64 <= scanLimit; f64 += 2) {
  const v0 = view.getFloat64(f64, false)
  if (!isFinite(v0) || v0 < 0 || v0 > 100) continue  // starts near 0

  // scan forward for a sequence that rises then resets multiple times
  let prevVal = v0, resets = [], maxSeen = 0, bad = false

  for (let i = 1; i < 50000 && f64 + i * STRIDE + 8 <= byteLen; i++) {
    const val = view.getFloat64(f64 + i * STRIDE, false)
    if (!isFinite(val) || val < 0 || val > 10000) { bad = true; break }
    if (prevVal > 100 && val < 20) {
      // reset: value dropped from >100 back to near 0
      const recOff = f64 + i * STRIDE - 8
      const timeS = readU64(recOff) / 1e9
      resets.push({ timeS, resetTo: val, resetFrom: prevVal })
      if (resets.length > 20) break
    }
    maxSeen = Math.max(maxSeen, val)
    prevVal = val
  }

  if (bad || resets.length < 3) continue

  // Validate intervals
  let valid = true
  for (let j = 1; j < resets.length; j++) {
    const gap = resets[j].timeS - resets[j-1].timeS
    if (gap < 25 || gap > 400) { valid = false; break }
  }
  if (!valid) continue
  if (resets[0].timeS < gpsStartTs - 60 || resets[0].timeS > gpsEndTs + 60) continue

  found2 = { f64Pos: f64, resets, maxSeen }
  console.log(`  FOUND at f64=${f64} (recOff=${f64-8}), maxSeen=${maxSeen.toFixed(1)}`)
  break
}

if (found2) {
  console.log(`  Resets (S/F crossings):`)
  found2.resets.forEach((r,i) => {
    console.log(`    Lap ${i+1}: timeS=${r.timeS.toFixed(6)}s (${r.resetFrom.toFixed(1)} → ${r.resetTo.toFixed(1)})`)
  })
} else {
  console.log('  Not found.')
}

// ── STRATEGY 3: scan for a "lap elapsed time" channel (resets to 0) ──────────
// Time-in-lap channel. Values increase 0→~62, then reset to 0 at each crossing.
console.log('\n=== SCAN: lap elapsed time channel (resets to ~0 each lap) ===')

let found3 = null
for (let f64 = 8; f64 <= scanLimit; f64 += 2) {
  const v0 = view.getFloat64(f64, false)
  if (!isFinite(v0) || v0 < 0 || v0 > 5) continue  // starts near 0 in seconds

  let prevVal = v0, resets = [], bad = false

  for (let i = 1; i < 50000 && f64 + i * STRIDE + 8 <= byteLen; i++) {
    const val = view.getFloat64(f64 + i * STRIDE, false)
    if (!isFinite(val) || val < 0 || val > 600) { bad = true; break }
    if (prevVal > 30 && val < 5) {
      const recOff = f64 + i * STRIDE - 8
      const timeS = readU64(recOff) / 1e9
      resets.push({ timeS, resetTo: val, resetFrom: prevVal })
      if (resets.length > 20) break
    }
    prevVal = val
  }

  if (bad || resets.length < 3) continue

  let valid = true
  for (let j = 1; j < resets.length; j++) {
    const gap = resets[j].timeS - resets[j-1].timeS
    if (gap < 25 || gap > 400) { valid = false; break }
  }
  if (!valid) continue
  if (resets[0].timeS < gpsStartTs - 60 || resets[0].timeS > gpsEndTs + 60) continue

  found3 = { f64Pos: f64, resets }
  console.log(`  FOUND at f64=${f64} (recOff=${f64-8})`)
  break
}

if (found3) {
  console.log(`  Resets:`)
  found3.resets.forEach((r,i) => {
    console.log(`    Lap ${i+1}: timeS=${r.timeS.toFixed(6)}s`)
  })
} else {
  console.log('  Not found.')
}

// ── STRATEGY 4: look at file header region for lap time summary ───────────────
// Many data loggers store a lap summary table in the header (total laps, each lap time in ms).
// Look for a sequence of integers that match the expected lap times (~62000ms each).
console.log('\n=== SCAN: header lap summary (uint32 values ~62000ms) ===')

// Read first 8192 bytes for header analysis
const headerEnd = Math.min(byteLen, 65536)
const lapTimeTargetMs = Math.round(sessionDuration / roughLaps * 1000)
console.log(`Target lap time: ~${lapTimeTargetMs}ms`)

for (let off = 0; off < headerEnd - 4; off += 2) {
  // Try uint32 LE
  const v = view.getUint32(off, true)
  if (v < 50000 || v > 200000) continue  // 50-200 seconds in ms
  // Look for N consecutive similar values
  const lapTimes = [v]
  for (let k = 1; k <= 12; k++) {
    const nextOff = off + k * 4
    if (nextOff + 4 > headerEnd) break
    const nv = view.getUint32(nextOff, true)
    if (nv < 50000 || nv > 200000) break
    if (Math.abs(nv - lapTimes[0]) > 10000) break  // within 10s of first
    lapTimes.push(nv)
  }
  if (lapTimes.length >= 4) {
    console.log(`  Candidate at off=${off}: ${lapTimes.map(v=>(v/1000).toFixed(3)+'s').join(', ')}`)
  }
}

// Also try uint32 BE
for (let off = 0; off < headerEnd - 4; off += 2) {
  const v = view.getUint32(off, false)
  if (v < 50000 || v > 200000) continue
  const lapTimes = [v]
  for (let k = 1; k <= 12; k++) {
    const nextOff = off + k * 4
    if (nextOff + 4 > headerEnd) break
    const nv = view.getUint32(nextOff, false)
    if (nv < 50000 || nv > 200000) break
    if (Math.abs(nv - lapTimes[0]) > 10000) break
    lapTimes.push(nv)
  }
  if (lapTimes.length >= 4) {
    console.log(`  Candidate (BE) at off=${off}: ${lapTimes.map(v=>(v/1000).toFixed(3)+'s').join(', ')}`)
  }
}
console.log('  Done.')

console.log('\n=== SUMMARY ===')
if (found1) console.log('✓ Lap number channel found (Strategy 1)')
if (found2) console.log('✓ Lap distance reset channel found (Strategy 2)')
if (found3) console.log('✓ Lap elapsed time channel found (Strategy 3)')
if (!found1 && !found2 && !found3) console.log('✗ No internal lap markers found in channel data')
