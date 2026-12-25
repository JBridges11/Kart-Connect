import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
const byteLen = buf.length

// Known lap times from the display (seconds) – we'll search for these as float64 BE
const knownLaps = [61.80, 61.90, 62.00, 62.20, 62.30, 62.50]

// ── 1. Full scan for float64 BE values in 55–70 s range (possible lap time channel) ──
console.log('\n=== SCAN: float64 BE values in range 55–70 s (lap time candidates) ===')
const hits = []
for (let off = 0; off <= byteLen - 8; off += 8) {
  try {
    const v = view.getFloat64(off, false)
    if (v >= 55 && v <= 70 && isFinite(v)) hits.push({ off, v })
  } catch {}
}
console.log(`Found ${hits.length} float64 BE values in [55,70]:`)
hits.forEach(h => console.log(`  off=${h.off}  val=${h.v.toFixed(4)}`))

// ── 2. Scan stride-16 blocks for lap-time-range channel ──
// Each block: 8-byte uint64 timestamp (ns) + 8-byte float64 value
console.log('\n=== SCAN: stride-16 blocks with avg value 55–70 (≥4 records) ===')
// Find block starts by looking for runs of stride-16 records where float64 in [55,70]
for (let off = 0; off <= byteLen - 16 * 4; off += 8) {
  let count = 0
  let sum = 0
  let cur = off
  while (cur + 16 <= byteLen) {
    try {
      const v = view.getFloat64(cur + 8, false)
      if (v >= 55 && v <= 70 && isFinite(v)) { sum += v; count++; cur += 16 }
      else break
    } catch { break }
  }
  if (count >= 3) {
    console.log(`  off=${off}  count=${count}  avg=${(sum/count).toFixed(4)}  first=${view.getFloat64(off+8,false).toFixed(4)}`)
    // Print all values in this block
    for (let i = 0; i < count && i < 20; i++) {
      const ts = Number(view.getBigUint64(off + i*16, false))
      const v  = view.getFloat64(off + i*16 + 8, false)
      console.log(`    [${i}] ts=${ts}ns (${(ts/1e9).toFixed(3)}s)  val=${v.toFixed(4)}`)
    }
  }
}

// ── 3. Scan for values in centiseconds (6100–6300) or milliseconds (61000–63000) ──
console.log('\n=== SCAN: float64 BE values in [6100,6300] (centiseconds?) ===')
for (let off = 0; off <= byteLen - 8; off += 8) {
  try {
    const v = view.getFloat64(off, false)
    if (v >= 6100 && v <= 6300 && isFinite(v)) {
      const ts = off >= 8 ? Number(view.getBigUint64(off - 8, false)) : 0
      console.log(`  off=${off}  val=${v.toFixed(2)}  prev_u64=${ts}`)
    }
  } catch {}
}

console.log('\n=== SCAN: float64 BE values in [61000,63000] (milliseconds?) ===')
const msHits = []
for (let off = 0; off <= byteLen - 8; off += 8) {
  try {
    const v = view.getFloat64(off, false)
    if (v >= 61000 && v <= 63000 && isFinite(v)) msHits.push({ off, v })
  } catch {}
}
console.log(`Found ${msHits.length} float64 BE values in [61000,63000]:`)
msHits.slice(0, 30).forEach(h => console.log(`  off=${h.off}  val=${h.v.toFixed(2)}`))

// ── 4. Look for the 6 known lap times as float32 BE ──
console.log('\n=== SCAN: float32 BE matching known lap times ±0.05 ===')
for (let off = 0; off <= byteLen - 4; off += 4) {
  try {
    const v = view.getFloat32(off, false)
    if (knownLaps.some(l => Math.abs(v - l) < 0.05)) {
      console.log(`  off=${off}  val=${v.toFixed(4)} (matches ${knownLaps.find(l=>Math.abs(v-l)<0.05)})`)
    }
  } catch {}
}

// ── 5. Look for exact integer centiseconds (6180, 6190, 6200, 6220, 6230, 6250) as uint32 BE ──
console.log('\n=== SCAN: uint32 BE matching lap times in centiseconds ===')
const csTimes = [6180, 6190, 6200, 6220, 6230, 6250]
for (let off = 0; off <= byteLen - 4; off += 4) {
  const v = view.getUint32(off, false)
  if (csTimes.includes(v)) {
    console.log(`  off=${off}  val=${v}cs = ${(v/100).toFixed(2)}s  context bytes: ${[...buf.slice(Math.max(0,off-8),off+12)].map(b=>b.toString(16).padStart(2,'0')).join(' ')}`)
  }
}

// ── 6. Look for exact integer milliseconds as uint32 BE ──
console.log('\n=== SCAN: uint32 BE matching lap times in milliseconds ===')
const msTimes = [61800, 61900, 62000, 62200, 62300, 62500]
for (let off = 0; off <= byteLen - 4; off += 4) {
  const v = view.getUint32(off, false)
  if (msTimes.includes(v)) {
    console.log(`  off=${off}  val=${v}ms = ${(v/1000).toFixed(3)}s  context: ${[...buf.slice(Math.max(0,off-4),off+8)].map(b=>b.toString(16).padStart(2,'0')).join(' ')}`)
  }
}
