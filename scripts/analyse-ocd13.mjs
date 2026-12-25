import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

log(`File: ${buf.length} bytes\n`)

// CONFIRMED: GPS data found!
// Lat float64 at 449289, 449305, 449321... (stride 16) - exactly matching CSV
// Lon float64 at 522426, 522442, 522458... (stride 16) - exactly matching CSV

// STEP 1: Read the raw bytes around the lat block start
log('=== 64 bytes around lat hit @449289 ===')
for (let off = 449264; off < 449352; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  const f64 = buf.readDoubleBE(off)
  const f64at1 = buf.readDoubleBE(off+1)
  const marker = (off === 449280) ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}  |${asc}| f64@+0=${f64.toFixed(6)} f64@+1=${f64at1.toFixed(6)}`)
}

// STEP 2: Find the record format for lat
// We know lat float64 starts at 449289. Find what offset within the record it is.
// Try to read the exact 8 bytes at 449289
log('\n=== Exact 16 bytes starting at 449280 (before lat hit) and 449289 ===')
const latHex = [...buf.slice(449280, 449305)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`  449280-449304: ${latHex}`)
// Float64 at 449289:
const lat0 = buf.readDoubleBE(449289)
log(`  f64 at 449289: ${lat0.toFixed(9)} (CSV row 1: 42.485034000)`)
// Show the 4 bytes before:
const before4 = [...buf.slice(449285, 449289)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`  4 bytes before lat @449285: ${before4}`)
// Show the 4 bytes after:
const after4 = [...buf.slice(449297, 449301)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`  4 bytes after lat @449297: ${after4}`)

// STEP 3: Same for lon
log('\n=== 64 bytes around lon hit @522426 ===')
for (let off = 522400; off < 522464; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const marker = (off === 522416) ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}`)
}
const lon0 = buf.readDoubleBE(522426)
log(`\n  f64 at 522426: ${lon0.toFixed(9)} (CSV row 1: 12.071402000)`)
const lonBefore4 = [...buf.slice(522422, 522426)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
const lonAfter4 = [...buf.slice(522434, 522438)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`  4 bytes before lon @522422: ${lonBefore4}`)
log(`  4 bytes after lon @522434: ${lonAfter4}`)

// STEP 4: Extract the first 20 lat/lon pairs and compare with CSV
log('\n=== First 20 lat/lon pairs from OCD vs CSV ===')
const csvLat = [42.485034,42.485024,42.485014,42.485005,42.484995,42.484984,42.484974,42.484963,42.484952,42.484940,42.484929,42.484919,42.484907,42.484896,42.484884,42.484873,42.484862,42.484850,42.484839,42.484828]
const csvLon = [12.071402,12.071407,12.071410,12.071414,12.071417,12.071420,12.071423,12.071426,12.071429,12.071433,12.071437,12.071440,12.071444,12.071448,12.071453,12.071457,12.071461,12.071466,12.071470,12.071474]

for (let i = 0; i < 20; i++) {
  const lat = buf.readDoubleBE(449289 + i*16)
  const lon = buf.readDoubleBE(522426 + i*16)
  const dLat = (lat - csvLat[i]).toFixed(9)
  const dLon = (lon - csvLon[i]).toFixed(9)
  log(`  Row ${i+1}: OCD=(${lat.toFixed(6)},${lon.toFixed(6)}) CSV=(${csvLat[i]},${csvLon[i]}) Δ=(${dLat},${dLon})`)
}

// STEP 5: Find block end for lat and lon
log('\n=== Finding lat block end ===')
let latRecCount = 0
for (let off = 449289; off < buf.length - 8; off += 16) {
  const v = buf.readDoubleBE(off)
  if (!isFinite(v) || v < 40 || v > 45) break
  latRecCount++
}
log(`  Lat records in first continuous block (lat 40-45): ${latRecCount}`)
log(`  Lat block spans: 449289 to ${449289 + latRecCount*16}`)
log(`  Duration at 10 Hz: ${latRecCount/10} seconds`)

log('\n=== Finding lon block end ===')
let lonRecCount = 0
for (let off = 522426; off < buf.length - 8; off += 16) {
  const v = buf.readDoubleBE(off)
  if (!isFinite(v) || v < 10 || v > 15) break
  lonRecCount++
}
log(`  Lon records in first continuous block (lon 10-15): ${lonRecCount}`)
log(`  Lon block spans: 522426 to ${522426 + lonRecCount*16}`)
log(`  Duration at 10 Hz: ${lonRecCount/10} seconds`)

// STEP 6: Relationship between lat and lon blocks
log('\n=== Lat/Lon block relationship ===')
log(`  Lat starts at: 449289`)
log(`  Lon starts at: 522426`)
log(`  Gap: ${522426 - 449289} bytes`)
log(`  Gap / 16: ${(522426 - 449289) / 16} records`)
log(`  Lat block: ${latRecCount} records = ${latRecCount * 16} bytes`)
log(`  Lat ends at: ${449289 + latRecCount * 16}`)
log(`  Lon starts at: 522426 - lat_end = ${522426 - (449289 + latRecCount * 16)} byte gap`)

// STEP 7: Extract full GPS track from the first session
// If lat block has N records starting at 449289 and lon block has N records starting at 522426:
// These should be the same N (same sample rate)
// Use the minimum of the two as the safe count
const safeCount = Math.min(latRecCount, lonRecCount)
log(`\n=== Extracting GPS track (${safeCount} points) ===`)
const track = []
for (let i = 0; i < safeCount; i++) {
  const lat = buf.readDoubleBE(449289 + i * 16)
  const lon = buf.readDoubleBE(522426 + i * 16)
  track.push({lat, lon})
}
log(`  Extracted ${track.length} GPS points`)
log(`  First point: (${track[0].lat.toFixed(6)}, ${track[0].lon.toFixed(6)})`)
log(`  Last point:  (${track[track.length-1].lat.toFixed(6)}, ${track[track.length-1].lon.toFixed(6)})`)

// Compute bounding box
const minLat = Math.min(...track.map(p=>p.lat))
const maxLat = Math.max(...track.map(p=>p.lat))
const minLon = Math.min(...track.map(p=>p.lon))
const maxLon = Math.max(...track.map(p=>p.lon))
log(`  Bounding box: lat [${minLat.toFixed(6)}, ${maxLat.toFixed(6)}] lon [${minLon.toFixed(6)}, ${maxLon.toFixed(6)}]`)

// Save the GPS track as CSV for verification
const gpsCsv = ['lat,lon', ...track.map(p=>`${p.lat.toFixed(8)},${p.lon.toFixed(8)}`)].join('\n')
writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-gps-track.csv', gpsCsv)
log(`  Saved GPS track to scripts/ocd-gps-track.csv`)

// STEP 8: Also extract RPM for the same records
log('\n=== First 20 RPM values from OCD ===')
const csvRpm = [6209,6361,6661,6906,6993,6824,6857,6996,7068,7075,7126,7238,7361,7244,7217,7182,7115,7045,6967,6905]
// RPM block: f64 at record+6, records start at 12080
const rpmBase = 12080
for (let i = 0; i < 20; i++) {
  const rpm = buf.readDoubleBE(rpmBase + i*16 + 6)
  log(`  Row ${i+1}: OCD_RPM=${rpm.toFixed(0)} CSV=${csvRpm[i]} Δ=${(rpm-csvRpm[i]).toFixed(0)}`)
}

// STEP 9: Find the record structure (what are the non-data bytes in each record?)
log('\n=== Record structure analysis (lat records) ===')
// Print first 3 full 16-byte records surrounding the lat data
// We know lat f64 starts at 449289, so within the record it's at byte (449289 mod 16) = 9
// But that would mean bytes 9-16 are the float64... cross-boundary issue
// Let's check if maybe the stride between FLOAT64 values is not 16 but the RECORD size is different

// Actually: stride = 16 (confirmed). The float64 at 449289 followed by float64 at 449305 = 16 bytes.
// The 8-byte float64 at 449289 covers bytes 449289-449296 (inclusive).
// The next 8-byte float64 at 449305 covers bytes 449305-449312.
// Gap between end of float64_0 and start of float64_1: bytes 449297-449304 = 8 bytes.
// So the record could be: [8 bytes f64] [8 bytes other] = 16 bytes starting at 449289.
// OR: [k bytes] [8 bytes f64] [16-k-8 bytes] with records starting at 449289-k.

// If records start at 449289: [f64:8][other:8] - but then no "before" bytes
// If records start at 449289-1=449288: [1 byte][f64:8][7 bytes]
// If records start at 449289-4=449285: [4 bytes][f64:8][4 bytes]
// If records start at 449289-7=449282: [7 bytes][f64:8][1 byte]
// If records start at 449289-8=449281: [8 bytes][f64:8][0 bytes] - record size = 16 ✓

// Let me check if record starts at 449289 (so f64 is at byte 0 of record):
log('  If f64 at byte 0 of record (record_start=449289):')
for (let i = 0; i < 5; i++) {
  const recOff = 449289 + i * 16
  const hex = [...buf.slice(recOff, recOff+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  log(`    Rec ${i}: ${hex} → f64=${buf.readDoubleBE(recOff).toFixed(6)} then [${[...buf.slice(recOff+8,recOff+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')}]`)
}

// Also show what's 9 bytes BEFORE 449289 (if 9 bytes of record header precede f64):
log('  9 bytes before lat@449289: ' + [...buf.slice(449280, 449289)].map(b=>b.toString(16).padStart(2,'0')).join(' '))
log('  Record layout (record_start=449280, f64 at byte 9):')
const rec0 = [...buf.slice(449280, 449296)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`    449280-449295: ${rec0}`)
const rec1 = [...buf.slice(449296, 449312)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`    449296-449311: ${rec1}  ← but f64 at 449305 = 449296+9 which crosses into rec2!`)

// The only valid interpretation that keeps f64 within a record:
// f64 at byte 0 of a 16-byte record: record_start = 449289
log('\n  *** Conclusion: f64 is at byte 0 of each 16-byte record ***')
log('  Record = [8 bytes f64] [8 bytes: timestamp/other]')
log('  For lat, first record starts at 449289')
log('  8 bytes after lat f64: ' + [...buf.slice(449297, 449305)].map(b=>b.toString(16).padStart(2,'0')).join(' '))
// Show 5 records' "other" bytes
for (let i = 0; i < 5; i++) {
  const f64 = buf.readDoubleBE(449289 + i*16)
  const other = [...buf.slice(449297 + i*16, 449305 + i*16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const u32be = buf.readUInt32BE(449297 + i*16)
  log(`  Rec ${i}: lat=${f64.toFixed(6)} | other=[${other}] u32be=${u32be}`)
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis13.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines to scripts/ocd-analysis13.txt`)
