import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

log(`File: ${buf.length} bytes\n`)

// CONFIRMED channel blocks (float64 BE, 16-byte records):
// Int_Temp:  start=4752,  first_f64=25.57  (at offset +4 in record)
// RPM:       start=12080, first_f64=6192   (at offset +6 in record)
// GPS_Spd:   first hit ~246966, f64=39.001 (stride 16, offset within record TBD)
// Temp_2:    hit=340008,  f64=255.52       (at offset +4 in record? let's check)
// Alt:       hit=595563,  f64=321.04

// STEP 1: Find exact GPS_Spd block boundaries
log('=== GPS_Spd block: walk backward from 246966 to find start ===')
// GPS speed should be 0-150 km/h. At the very first record it could be near 0.
// Walk backward at stride 16, checking float64 at different offsets within the record.
// We know float64 is somewhere at offset+6 (from the RPM block pattern)
// OR offset+4 (from Int_Temp) OR possibly offset+8 (from alt/GPS area)

// First: determine which byte within the record the GPS_Spd float64 is at
// We know hit @246966, let's check 246966 % 16 to infer alignment
log(`  246966 % 16 = ${246966 % 16}`)
// If stride is 16 and hits are at 246966, 246982 (=246966+16), ...
// then within the record, the f64 starts at 246966 % 16 = ?
const gpsHitBase = 246966
log(`  First GPS_Spd hit base: ${gpsHitBase}, mod16=${gpsHitBase%16}`)
// So the record that contains this hit starts at: gpsHitBase - (gpsHitBase % 16) + ?
// Actually, hit IS the offset where the float64 starts. The record start is:
// hit - (float64_offset_in_record)
// If float64 is at record+6 (like RPM): record start = 246966 - 6 = 246960
const gpsRecordStart0 = gpsHitBase - 6 // if f64 at +6
const gpsRecordStart1 = gpsHitBase - 4 // if f64 at +4
const gpsRecordStart2 = gpsHitBase - 8 // if f64 at +8
log(`  Possible record starts: ${gpsRecordStart0} (f64@+6), ${gpsRecordStart1} (f64@+4), ${gpsRecordStart2} (f64@+8)`)

// Walk backward from gpsHitBase to find block start
for (const f64Off of [4, 6, 8]) {
  let blockStart = gpsHitBase - f64Off  // assumed record start for the hit
  let recsBack = 0
  for (let rec = gpsHitBase - f64Off; rec >= 0; rec -= 16) {
    const v = buf.readDoubleBE(rec + f64Off)
    if (!isFinite(v) || v < 0 || v > 200) {
      log(`  f64@+${f64Off}: GPS_Spd block starts at rec=${rec+16}, recsBack=${recsBack}`)
      blockStart = rec + 16
      break
    }
    recsBack++
  }
  // Show first few records from blockStart
  const firstVals = []
  for (let i = 0; i < 8; i++) firstVals.push(buf.readDoubleBE(blockStart + i*16 + f64Off).toFixed(2))
  log(`    First 8 values (from blockStart, f64@+${f64Off}): ${firstVals.join(', ')}`)
}

// STEP 2: Find GPS_Spd block end (walk forward from the hit)
log('\n=== GPS_Spd block: walk forward to find end ===')
for (const f64Off of [4, 6, 8]) {
  let recEnd = gpsHitBase - f64Off
  let recCount = 0
  while (recEnd < buf.length - 16) {
    const v = buf.readDoubleBE(recEnd + f64Off)
    if (!isFinite(v) || v < 0 || v > 200) break
    recCount++
    recEnd += 16
  }
  log(`  f64@+${f64Off}: block ends at ${recEnd}, records=${recCount}`)
  // Show last few values
  const lastVals = []
  for (let i = Math.max(0, recCount-5); i < recCount; i++) {
    const off = (gpsHitBase - f64Off) + i * 16
    lastVals.push(buf.readDoubleBE(off + f64Off).toFixed(2))
  }
  log(`    Last values: ${lastVals.join(', ')}`)
}

// STEP 3: Scan between GPS_Spd area (250K) and Temp_2 (340K) for channels
// Look for any float64 block with consistent values in the GPS coordinate range
log('\n=== Scanning 230000-340000 for float64 clusters ===')
// Look for runs of float64 values in specific ranges
const ranges = [
  {name:'Lat', lo:42.4, hi:42.6},
  {name:'Lon', lo:12.0, hi:12.2},
  {name:'Alt', lo:300, hi:340},
  {name:'Heading', lo:0, hi:360},
  {name:'Temp1', lo:20, hi:100},
  {name:'PDOP', lo:0.5, hi:5},
]

for (const r of ranges) {
  const hits = []
  for (let off = 230000; off < 340000; off++) {
    const v = buf.readDoubleBE(off)
    if (v > r.lo && v < r.hi) hits.push({off, v})
  }
  if (hits.length > 0) {
    log(`  ${r.name} (${r.lo}-${r.hi}): ${hits.length} hits`)
    log(`    First 5: ${hits.slice(0,5).map(h=>`@${h.off}:${h.v.toFixed(4)}`).join(', ')}`)
    if (hits.length > 2) {
      const strides = hits.slice(1,30).map((h,i) => h.off - hits[i].off)
      const freq = {}
      strides.forEach(s => freq[s] = (freq[s]||0)+1)
      log(`    Strides: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
    }
  }
}

// STEP 4: Similar scan between Temp_2 (340K) and Alt (595K)
log('\n=== Scanning 340000-600000 for Lat/Lon clusters ===')
for (const r of ranges) {
  const hits = []
  for (let off = 340000; off < 600000; off++) {
    const v = buf.readDoubleBE(off)
    if (v > r.lo && v < r.hi) hits.push({off, v})
  }
  if (hits.length > 0) {
    log(`  ${r.name} (${r.lo}-${r.hi}): ${hits.length} hits`)
    log(`    First 10: ${hits.slice(0,10).map(h=>`@${h.off}:${h.v.toFixed(4)}`).join(', ')}`)
    if (hits.length > 2) {
      const strides = hits.slice(1,30).map((h,i) => h.off - hits[i].off)
      const freq = {}
      strides.forEach(s => freq[s] = (freq[s]||0)+1)
      log(`    Strides: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
    }
  }
}

// STEP 5: Full-file scan for float64 in Viterbo lat range (42.48-42.50) with stride 16
log('\n=== Full file: all float64 in Viterbo lat range 42.48-42.50 (offset-aligned at 16) ===')
const latHits = []
for (let off = 0; off < buf.length - 8; off++) {
  const v = buf.readDoubleBE(off)
  if (v > 42.48 && v < 42.50) latHits.push({off, v})
}
log(`Total Viterbo lat hits: ${latHits.length}`)
latHits.slice(0,30).forEach(h => log(`  @${h.off} (mod16=${h.off%16}): ${h.v.toFixed(6)}`))
if (latHits.length > 2) {
  const strides = latHits.slice(1,30).map((h,i) => h.off - latHits[i].off)
  const freq = {}
  strides.forEach(s => freq[s] = (freq[s]||0)+1)
  log(`Strides: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
}

// STEP 6: Full-file scan for float64 in Viterbo lon range (12.06-12.09)
log('\n=== Full file: all float64 in Viterbo lon range 12.06-12.09 ===')
const lonHits = []
for (let off = 0; off < buf.length - 8; off++) {
  const v = buf.readDoubleBE(off)
  if (v > 12.06 && v < 12.09) lonHits.push({off, v})
}
log(`Total Viterbo lon hits: ${lonHits.length}`)
lonHits.slice(0,30).forEach(h => log(`  @${h.off} (mod16=${h.off%16}): ${h.v.toFixed(6)}`))
if (lonHits.length > 2) {
  const strides = lonHits.slice(1,30).map((h,i) => h.off - lonHits[i].off)
  const freq = {}
  strides.forEach(s => freq[s] = (freq[s]||0)+1)
  log(`Strides: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
}

// STEP 7: Check if GPS is stored as float32 between the RPM and GPS_Spd blocks
log('\n=== Full file: float32 Viterbo lat 42.48-42.50 ===')
const f32Lat = []
for (let off = 0; off < buf.length - 4; off++) {
  const v = buf.readFloatBE(off)
  if (v > 42.48 && v < 42.50) f32Lat.push({off, v})
}
log(`Float32 lat hits: ${f32Lat.length}`)
f32Lat.slice(0,20).forEach(h => log(`  @${h.off} (mod16=${h.off%16}): ${h.v.toFixed(4)}`))

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis12.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines.`)
