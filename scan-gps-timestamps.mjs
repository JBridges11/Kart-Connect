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

// Find GPS lat block (values in 40-50 deg for Italy/central Europe)
console.log('\n=== GPS LAT BLOCK SEARCH (values 40-50 deg) ===')
let found = null
for (let f64 = 8; f64 + 8 <= byteLen; f64 += 2) {
  const lat0 = view.getFloat64(f64, false)
  if (!isFinite(lat0) || lat0 < 40 || lat0 > 50) continue

  let count = 0
  let prevLat = lat0
  for (let j = f64; j + 8 <= byteLen; j += STRIDE) {
    const lat = view.getFloat64(j, false)
    if (!isFinite(lat) || lat < 38 || lat > 52) break
    if (Math.abs(lat - prevLat) > 0.02) break
    prevLat = lat
    count++
    if (count + (byteLen - j) / STRIDE < 500) break
  }
  if (count < 500) continue
  console.log(`  Found lat block at f64=${f64} (latOff=${f64-8}) count=${count} first=${lat0.toFixed(6)}`)
  found = { latOff: f64 - 8, count }
  break
}

if (!found) { console.log('No GPS lat block found'); process.exit(1) }

// Print first 20 timestamps from lat block to see sample rate
console.log('\n=== GPS LAT TIMESTAMPS (first 20 samples) ===')
let prevTs = null
for (let i = 0; i < Math.min(20, found.count); i++) {
  const rec = found.latOff + i * STRIDE
  const tsNs = readU64(rec)
  const timeS = tsNs / 1e9
  const lat = view.getFloat64(rec + 8, false)
  const diff = prevTs !== null ? (tsNs - prevTs) / 1e6 : null
  console.log(`  [${i}] timeS=${timeS.toFixed(9)}  lat=${lat.toFixed(6)}  dt=${diff !== null ? diff.toFixed(3)+'ms' : 'first'}`)
  prevTs = tsNs
}

// Print samples around where S/F crossing would be (look for repeating lat pattern)
console.log('\n=== ALL UNIQUE TIMESTAMP INTERVALS ===')
const intervals = new Set()
for (let i = 1; i < Math.min(200, found.count); i++) {
  const t0 = readU64(found.latOff + (i-1) * STRIDE)
  const t1 = readU64(found.latOff + i * STRIDE)
  intervals.add(Math.round((t1 - t0) / 1e5) / 10)  // round to 0.1ms
}
console.log(`  Intervals (ms): ${[...intervals].sort((a,b)=>a-b).join(', ')}`)
