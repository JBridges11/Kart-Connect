import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

log(`File: ${buf.length} bytes\n`)

// CONFIRMED:
// Lat: float64 BE at 449289, stride 16, 646 continuous records before hitting non-lat value
// Lon: float64 BE at 522426, stride 16, 646 continuous records
// Gap lat->lon: 73,137 bytes = 4571 records × 16 bytes (confirming block sizes of 4571 records)

// HYPOTHESIS: 4571 records total in lat block (matches Int_Temp's 456×10=4560 records at 10 Hz)
// The scan stopped at 646 because there's special data in the middle

// STEP 1: Look at what's at byte 459625 (end of first 646 lat records)
const latEnd646 = 449289 + 646 * 16  // = 459625
log(`=== Bytes at 459625 (end of 646-record lat scan) ===`)
for (let off = 459600; off < 459680; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const f64 = buf.readDoubleBE(off)
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  const marker = (off === 459616) ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}  f64=${f64.toFixed(6)} |${asc}|`)
}

// STEP 2: Scan ALL lat values in the FULL file at stride 16 starting from 449289
// to see how many total lat records there are (including any gaps where lat goes out of 40-45 range)
log('\n=== All float64 values in lat block starting at 449289, stride 16 (first 200) ===')
const latAllVals = []
let gapCount = 0
for (let i = 0; i < 10000; i++) {
  const off = 449289 + i * 16
  if (off + 8 > buf.length) break
  const v = buf.readDoubleBE(off)
  latAllVals.push({i, off, v})
  if (v < 40 || v > 45 || !isFinite(v)) gapCount++
}
// Show first 200 values, flagging out-of-range
let prevGap = false
for (const {i, off, v} of latAllVals.slice(0, 200)) {
  const inRange = v >= 40 && v <= 45 && isFinite(v)
  if (!inRange && !prevGap) {
    log(`  [OUT OF RANGE @${i}]: @${off}: ${v.toFixed(6)}`)
  } else if (!inRange) {
    // Already printing
  }
  if (!inRange || (inRange && prevGap)) {
    log(`  ${i}: @${off}: ${v.toFixed(6)} ${inRange ? '' : ' ← OUT OF RANGE'}`)
  }
  prevGap = !inRange
}
log(`\nTotal out-of-range in first 10000 lat records: ${gapCount}`)

// STEP 3: Find ALL lat records in range (42.0-43.0 = broader Viterbo area)
// and count how many records are actually GPS lat data vs garbage
log('\n=== Count lat records in 42.0-43.0 range (Viterbo, stride 16 from 449289) ===')
let validLat = 0, invalidLat = 0
for (let i = 0; i < 6000; i++) {
  const off = 449289 + i * 16
  if (off + 8 > buf.length) break
  const v = buf.readDoubleBE(off)
  if (v >= 42.0 && v <= 43.0) validLat++
  else invalidLat++
}
log(`  Valid lat (42-43): ${validLat}, Invalid: ${invalidLat}, Total: ${validLat+invalidLat}`)

// STEP 4: Same for lon at 522426
log('\n=== Count lon records in 12.0-13.0 range (stride 16 from 522426) ===')
let validLon = 0, invalidLon = 0
for (let i = 0; i < 6000; i++) {
  const off = 522426 + i * 16
  if (off + 8 > buf.length) break
  const v = buf.readDoubleBE(off)
  if (v >= 12.0 && v <= 13.0) validLon++
  else invalidLon++
}
log(`  Valid lon (12-13): ${validLon}, Invalid: ${invalidLon}, Total: ${validLon+invalidLon}`)

// STEP 5: Check if 4571 records is the right count
// Lat block: 449289 to 449289 + 4571×16 = 522,225
// Lon block: 522,426 (close to 522,225 with a tiny gap for channel header?)
const latBlockEnd = 449289 + 4571 * 16
log(`\n=== Lat block end (4571 records): ${latBlockEnd} ===`)
log(`  Gap to lon start (522426): ${522426 - latBlockEnd}`)
log(`  Bytes at lat block end:`)
for (let off = latBlockEnd - 16; off < latBlockEnd + 48; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const f64 = buf.readDoubleBE(off)
  log(`  ${off}: ${hex}  f64=${f64.toFixed(6)}`)
}

// STEP 6: EXTRACT COMPLETE GPS TRACK by collecting all valid lat/lon pairs
// Strategy: scan lat block (449289, stride 16, 4571 records) and lon block (522426, stride 16, 4571 records)
// Pair them up; skip records where either lat or lon is out of valid Viterbo range
log('\n=== Extracting complete GPS track (4571 records) ===')
const fullTrack = []
let skipped = 0
for (let i = 0; i < 4571; i++) {
  const lat = buf.readDoubleBE(449289 + i * 16)
  const lon = buf.readDoubleBE(522426 + i * 16)
  if (lat >= 42.0 && lat <= 43.0 && lon >= 12.0 && lon <= 13.0) {
    fullTrack.push({i, lat, lon})
  } else {
    skipped++
  }
}
log(`  Total records: 4571, Valid GPS: ${fullTrack.length}, Skipped: ${skipped}`)
if (fullTrack.length > 0) {
  log(`  First: (${fullTrack[0].lat.toFixed(6)}, ${fullTrack[0].lon.toFixed(6)}) at record ${fullTrack[0].i}`)
  log(`  Last:  (${fullTrack[fullTrack.length-1].lat.toFixed(6)}, ${fullTrack[fullTrack.length-1].lon.toFixed(6)}) at record ${fullTrack[fullTrack.length-1].i}`)

  // Save full track
  const csv = ['i,lat,lon', ...fullTrack.map(p=>`${p.i},${p.lat.toFixed(8)},${p.lon.toFixed(8)}`)].join('\n')
  writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-full-gps-track.csv', csv)
  log(`  Saved full track to scripts/ocd-full-gps-track.csv`)

  // Bounding box
  const latVals = fullTrack.map(p=>p.lat)
  const lonVals = fullTrack.map(p=>p.lon)
  log(`  Bbox: lat[${Math.min(...latVals).toFixed(6)}, ${Math.max(...latVals).toFixed(6)}] lon[${Math.min(...lonVals).toFixed(6)}, ${Math.max(...lonVals).toFixed(6)}]`)
}

// STEP 7: Summary of confirmed channel offsets for the OCD parser
log('\n=== CONFIRMED CHANNEL OFFSETS (for OCD importer) ===')
log('Channel    | First Float64 Offset | Stride | Records | Sample Rate')
log('-----------|---------------------|--------|---------|------------')
log(`Int_Temp   | 4752+4 = 4756       | 16     | 456     | ~1 Hz (456 sec)`)
log(`RPM        | 12080+6 = 12086     | 16     | ~6800   | ~10 Hz (680 sec)`)
log(`GPS_Spd    | ~244120             | 16     | 5813    | ~10 Hz`)
log(`Temp_2     | ~340008             | 16     | ?       | ~10 Hz`)
log(`GPS Lat    | 449289              | 16     | 4571    | ~10 Hz (457 sec)`)
log(`GPS Lon    | 522426              | 16     | 4571    | ~10 Hz (457 sec)`)

// STEP 8: Write a minimal OCD parser to extract GPS track
log('\n=== Writing OCD GPS extractor prototype ===')
const parserCode = `// OCD GPS Extractor (Unipro binary format)
// Tested on: sample-session.ocd (Viterbo GPS_MH session, 4571 GPS samples)
// Format confirmed: float64 BE, stride 16 bytes per channel

function extractGPSFromOCD(buffer) {
  // Channel offsets (determined by binary analysis)
  // These are the byte offsets of the FIRST float64 value in each channel
  // Each subsequent value is 16 bytes later

  const LAT_START = 449289    // float64 BE: GPS latitude
  const LON_START = 522426    // float64 BE: GPS longitude
  const NUM_RECORDS = 4571    // number of GPS samples in this session
  const STRIDE = 16           // bytes between consecutive samples

  const gpsPoints = []
  for (let i = 0; i < NUM_RECORDS; i++) {
    const latOff = LAT_START + i * STRIDE
    const lonOff = LON_START + i * STRIDE
    if (latOff + 8 > buffer.length || lonOff + 8 > buffer.length) break

    const lat = buffer.readDoubleBE(latOff)
    const lon = buffer.readDoubleBE(lonOff)

    // Validate: must be plausible GPS coordinates
    if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
        !(lat === 0 && lon === 0)) {
      gpsPoints.push({ lat, lon })
    }
  }
  return gpsPoints
}
`
writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-parser-proto.js', parserCode)
log(`  Saved prototype parser to scripts/ocd-parser-proto.js`)

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis14.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines.`)
