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

function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dLon/2)**2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a))
}

// Find GPS lat block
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
if (!latOff) { console.log('No GPS lat block found'); process.exit(1) }

// Find lon block (within 96 bytes after lat block)
const latEnd = latOff + gpsCount * STRIDE
let lonOff = null
for (let f64 = latEnd; f64 < latEnd + 96 && f64 + 8 <= byteLen; f64 += 2) {
  const lon0 = view.getFloat64(f64, false)
  if (!isFinite(lon0) || Math.abs(lon0) < 0.001 || lon0 < -180 || lon0 > 180) continue
  let count = 0, prevLon = lon0
  for (let j = f64; j + 8 <= byteLen; j += STRIDE) {
    const lon = view.getFloat64(j, false)
    if (!isFinite(lon) || lon < -180 || lon > 180 || Math.abs(lon - prevLon) > 0.02) break
    prevLon = lon; count++
  }
  if (count >= gpsCount * 0.9) { lonOff = f64 - 8; break }
}
if (!lonOff) { console.log('No GPS lon block found'); process.exit(1) }

// Read GPS points
const points = []
for (let i = 0; i < gpsCount; i++) {
  const latRec = latOff + i * STRIDE
  const lonRec = lonOff + i * STRIDE
  if (lonRec + 16 > byteLen) break
  const tsNs = readU64(latRec)
  const timeS = tsNs / 1e9
  const lat = view.getFloat64(latRec + 8, false)
  const lon = view.getFloat64(lonRec + 8, false)
  points.push({ timeS, lat, lon })
}
console.log(`Loaded ${points.length} GPS points`)
console.log(`First timeS: ${points[0].timeS.toFixed(6)}s, Last: ${points[points.length-1].timeS.toFixed(6)}s`)

// Detect S/F candidate
const SF_DETECT_M = 30, NEAR_M = 15, FAR_M = 60
const candidates = new Map()
for (let i = 0; i < points.length; i++) {
  const p = points[i]
  for (const [key, cand] of candidates) {
    if (haversineM(cand.lat, cand.lon, p.lat, p.lon) < SF_DETECT_M && p.timeS - cand.lastT > 30) {
      cand.count++; cand.lastT = p.timeS
    }
  }
  const key = `${Math.round(p.lat*1000)}_${Math.round(p.lon*1000)}`
  if (!candidates.has(key)) candidates.set(key, { lat: p.lat, lon: p.lon, count: 1, lastT: p.timeS })
}
let sfCand = null
for (const cand of candidates.values()) if (!sfCand || cand.count > sfCand.count) sfCand = cand
if (!sfCand) { console.log('No S/F candidate found'); process.exit(1) }
console.log(`\nS/F candidate: lat=${sfCand.lat.toFixed(6)} lon=${sfCand.lon.toFixed(6)} count=${sfCand.count}`)

// Detect crossings with parabolic interpolation
const rawCrossings = []
let wasFar = false, inZone = false
let zoneSamples = []

function flushZone() {
  if (!zoneSamples.length) return
  const minIdx = zoneSamples.reduce((mi, s, i) => s.d < zoneSamples[mi].d ? i : mi, 0)
  let crossTime = zoneSamples[minIdx].timeS
  if (minIdx > 0 && minIdx < zoneSamples.length - 1) {
    const prev = zoneSamples[minIdx - 1], min = zoneSamples[minIdx], next = zoneSamples[minIdx + 1]
    const denom = prev.d - 2 * min.d + next.d
    if (denom > 1e-9) {
      const h = (next.timeS - prev.timeS) / 2
      const offset = h * (prev.d - next.d) / (2 * denom)
      const clamped = Math.max(prev.timeS, Math.min(next.timeS, min.timeS + offset))
      console.log(`  Parabola: minIdx=${minIdx} of ${zoneSamples.length} samples, min.d=${min.d.toFixed(2)}m, offset=${offset.toFixed(4)}s, crossTime=${clamped.toFixed(6)}s (was ${min.timeS.toFixed(6)})`)
      crossTime = clamped
    }
  } else {
    console.log(`  No parabola: minIdx=${minIdx} of ${zoneSamples.length} samples`)
  }
  rawCrossings.push(crossTime)
  zoneSamples = []; inZone = false
}

for (const p of points) {
  const d = haversineM(sfCand.lat, sfCand.lon, p.lat, p.lon)
  if (d > FAR_M) { if (inZone) flushZone(); wasFar = true }
  else if (d < NEAR_M) { if (!inZone && wasFar) { inZone = true; wasFar = false }; if (inZone) zoneSamples.push({ timeS: p.timeS, d }) }
  else if (inZone) { flushZone() }
}
if (inZone) flushZone()

console.log(`\nRaw crossings (${rawCrossings.length}):`)
rawCrossings.forEach((t, i) => console.log(`  [${i}] ${t.toFixed(6)}s  (mod 0.1 = ${(t % 0.1).toFixed(6)})`))

console.log('\nLap times from crossings:')
for (let i = 1; i < rawCrossings.length; i++) {
  const lapMs = Math.round((rawCrossings[i] - rawCrossings[i-1]) * 1000)
  const m = Math.floor(lapMs / 60000), s = Math.floor((lapMs % 60000) / 1000), f = Math.floor((lapMs % 1000) / 10)
  console.log(`  Lap ${i}: ${rawCrossings[i].toFixed(6)} - ${rawCrossings[i-1].toFixed(6)} = ${(rawCrossings[i]-rawCrossings[i-1]).toFixed(6)}s → ${m}:${String(s).padStart(2,'0')}.${String(f).padStart(2,'0')}  [lapMs % 100 = ${lapMs % 100}]`)
}
