import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

// Known values from row 1 of Viterbo_telemetry.csv
// Time_s, Int_Temp, RPM, Temp_1, Temp_2, Lat, Lon, Alt, GPS_Spd, Heading
// 0.1111, 25.51, 6209, 26.35, 255.52, 42.485034, 12.071402, 321.159, 39.105, 158.279

const REFS = {
  lat:    42.485034,
  lon:    12.071402,
  alt:    321.159,
  speed:  39.105,
  rpm:    6209,
  heading: 158.279,
  temp2:  255.52,
  temp1:  26.35,
}

log('=== OCD cross-reference: known CSV values vs raw binary ===\n')
log(`File size: ${buf.length} bytes`)

// Helper: search for a 32-bit pattern
function search32(name, bytes4, desc) {
  const hits = []
  for (let off = 0; off < buf.length - 4; off++) {
    if (buf[off] === bytes4[0] && buf[off+1] === bytes4[1] && buf[off+2] === bytes4[2] && buf[off+3] === bytes4[3]) {
      hits.push(off)
    }
  }
  if (hits.length > 0 && hits.length < 200) {
    log(`  ${name} ${desc}: ${hits.length} hits at ${hits.slice(0,8).join(', ')}${hits.length > 8 ? ' ...' : ''}`)
    if (hits.length <= 5) {
      hits.forEach(off => {
        const ctx = [...buf.slice(Math.max(0,off-4), off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
        log(`    @${off}: ${ctx}`)
      })
    }
  }
  return hits
}

// Helper: search for a 64-bit pattern
function search64(name, bytes8, desc) {
  const hits = []
  for (let off = 0; off < buf.length - 8; off++) {
    let match = true
    for (let k = 0; k < 8; k++) if (buf[off+k] !== bytes8[k]) { match = false; break }
    if (match) hits.push(off)
  }
  if (hits.length > 0 && hits.length < 200) {
    log(`  ${name} ${desc}: ${hits.length} hits at ${hits.slice(0,8).join(', ')}${hits.length > 8 ? ' ...' : ''}`)
    if (hits.length <= 5) {
      hits.forEach(off => {
        const ctx = [...buf.slice(Math.max(0,off-4), off+20)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
        log(`    @${off}: ${ctx}`)
      })
    }
  }
  return hits
}

// For each reference value, try every encoding
const allHits = {}

for (const [key, val] of Object.entries(REFS)) {
  log(`\n--- ${key} = ${val} ---`)
  allHits[key] = {}

  // float32 BE
  {
    const b = Buffer.allocUnsafe(4); b.writeFloatBE(val);
    allHits[key].f32be = search32(key, b, `float32 BE [${[...b].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
  }
  // float32 LE
  {
    const b = Buffer.allocUnsafe(4); b.writeFloatLE(val);
    allHits[key].f32le = search32(key, b, `float32 LE [${[...b].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
  }
  // float64 BE
  {
    const b = Buffer.allocUnsafe(8); b.writeDoubleBE(val);
    allHits[key].f64be = search64(key, b, `float64 BE [${[...b].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
  }
  // float64 LE
  {
    const b = Buffer.allocUnsafe(8); b.writeDoubleLE(val);
    allHits[key].f64le = search64(key, b, `float64 LE [${[...b].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
  }

  // Integer encodings (scaled) — only for values that could be stored as integers
  if (key === 'lat' || key === 'lon') {
    // ×1e6 (common GPS integer format)
    const v6 = Math.round(val * 1e6)
    log(`  ${key}×1e6 = ${v6}`)
    const b32be = Buffer.allocUnsafe(4); b32be.writeInt32BE(v6)
    allHits[key].i32be_1e6 = search32(key, b32be, `int32 BE ×1e6 [${[...b32be].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
    const b32le = Buffer.allocUnsafe(4); b32le.writeInt32LE(v6)
    allHits[key].i32le_1e6 = search32(key, b32le, `int32 LE ×1e6 [${[...b32le].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
    // ×1e7
    const v7 = Math.round(val * 1e7)
    log(`  ${key}×1e7 = ${v7}`)
    const c32be = Buffer.allocUnsafe(4); c32be.writeInt32BE(v7)
    allHits[key].i32be_1e7 = search32(key, c32be, `int32 BE ×1e7 [${[...c32be].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
    const c32le = Buffer.allocUnsafe(4); c32le.writeInt32LE(v7)
    allHits[key].i32le_1e7 = search32(key, c32le, `int32 LE ×1e7 [${[...c32le].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
  }
  if (key === 'rpm') {
    // Raw uint16 or uint32
    const v = Math.round(val)
    log(`  RPM as uint16 BE/LE = ${v} (0x${v.toString(16)})`)
    const b16be = Buffer.allocUnsafe(2); b16be.writeUInt16BE(v)
    search32(key, [...b16be, 0x00, 0x00], `uint16 BE 0000`)
    const b16le = Buffer.allocUnsafe(2); b16le.writeUInt16LE(v)
    search32(key, [...b16le, 0x00, 0x00], `uint16 LE 0000`)
    // RPM ×10
    const v10 = v * 10
    log(`  RPM×10 = ${v10}`)
    const c32be = Buffer.allocUnsafe(4); c32be.writeUInt32BE(v10)
    allHits[key].u32be_x10 = search32(key, c32be, `uint32 BE ×10`)
  }
}

// Now: try to find clusters where multiple values appear near each other
// This would identify the record layout
log('\n\n=== Looking for co-location of lat + lon hits ===')
const latHits = [
  ...(allHits.lat.f32be || []),
  ...(allHits.lat.f32le || []),
  ...(allHits.lat.f64be || []),
  ...(allHits.lat.f64le || []),
  ...(allHits.lat.i32be_1e6 || []),
  ...(allHits.lat.i32le_1e6 || []),
  ...(allHits.lat.i32be_1e7 || []),
  ...(allHits.lat.i32le_1e7 || []),
].sort((a,b)=>a-b)
const lonHits = [
  ...(allHits.lon.f32be || []),
  ...(allHits.lon.f32le || []),
  ...(allHits.lon.f64be || []),
  ...(allHits.lon.f64le || []),
  ...(allHits.lon.i32be_1e6 || []),
  ...(allHits.lon.i32le_1e6 || []),
  ...(allHits.lon.i32be_1e7 || []),
  ...(allHits.lon.i32le_1e7 || []),
].sort((a,b)=>a-b)

log(`Total lat encoding hits: ${latHits.length}`)
log(`Total lon encoding hits: ${lonHits.length}`)

// Find lat hits that have a lon hit within ±32 bytes
const colocated = []
for (const latOff of latHits) {
  for (const lonOff of lonHits) {
    const dist = Math.abs(lonOff - latOff)
    if (dist > 0 && dist <= 64) {
      colocated.push({ latOff, lonOff, dist })
    }
  }
}
log(`\nLat+Lon pairs within 64 bytes: ${colocated.length}`)
colocated.slice(0, 20).forEach(({latOff, lonOff, dist}) => {
  const minOff = Math.min(latOff, lonOff) - 4
  const ctx = [...buf.slice(Math.max(0,minOff), minOff + 32)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  log(`  lat@${latOff} lon@${lonOff} (Δ${dist}): ${ctx}`)
})

// ALSO: scan more broadly for ANY float32 or int32 that could be the GPS
// lat value using less precise match (42.48 to 42.49 range)
log('\n\n=== Broad scan: any encoding producing lat 42.484-42.486, lon 12.070-12.073 ===')
// float32 BE
const broadLatHits = []
for (let off = 0; off < buf.length - 8; off++) {
  const lat = buf.readFloatBE(off)
  if (lat > 42.484 && lat < 42.486) {
    const lon = buf.readFloatBE(off + 4)
    if (lon > 12.070 && lon < 12.073) {
      broadLatHits.push({ off, lat, lon, enc: 'f32be' })
    }
  }
}
for (let off = 0; off < buf.length - 8; off++) {
  const lat = buf.readFloatLE(off)
  if (lat > 42.484 && lat < 42.486) {
    const lon = buf.readFloatLE(off + 4)
    if (lon > 12.070 && lon < 12.073) {
      broadLatHits.push({ off, lat, lon, enc: 'f32le' })
    }
  }
}
for (let off = 0; off < buf.length - 16; off++) {
  const lat = buf.readDoubleBE(off)
  if (lat > 42.484 && lat < 42.486) {
    const lon = buf.readDoubleBE(off + 8)
    if (lon > 12.070 && lon < 12.073) {
      broadLatHits.push({ off, lat, lon, enc: 'f64be' })
    }
  }
}
for (let off = 0; off < buf.length - 16; off++) {
  const lat = buf.readDoubleLE(off)
  if (lat > 42.484 && lat < 42.486) {
    const lon = buf.readDoubleLE(off + 8)
    if (lon > 12.070 && lon < 12.073) {
      broadLatHits.push({ off, lat, lon, enc: 'f64le' })
    }
  }
}
// int32 scaled (×1e6) — lat would be ~42485034
for (let off = 0; off < buf.length - 8; off++) {
  const ilat = buf.readInt32BE(off)
  if (ilat > 42484000 && ilat < 42486000) {
    const ilon = buf.readInt32BE(off + 4)
    if (ilon > 12070000 && ilon < 12073000) {
      broadLatHits.push({ off, lat: ilat/1e6, lon: ilon/1e6, enc: 'i32be_1e6' })
    }
  }
}
for (let off = 0; off < buf.length - 8; off++) {
  const ilat = buf.readInt32LE(off)
  if (ilat > 42484000 && ilat < 42486000) {
    const ilon = buf.readInt32LE(off + 4)
    if (ilon > 12070000 && ilon < 12073000) {
      broadLatHits.push({ off, lat: ilat/1e6, lon: ilon/1e6, enc: 'i32le_1e6' })
    }
  }
}
// int32 scaled (×1e7) — lat would be ~424850340
for (let off = 0; off < buf.length - 8; off++) {
  const ilat = buf.readInt32BE(off)
  if (ilat > 424840000 && ilat < 424860000) {
    const ilon = buf.readInt32BE(off + 4)
    if (ilon > 120700000 && ilon < 120730000) {
      broadLatHits.push({ off, lat: ilat/1e7, lon: ilon/1e7, enc: 'i32be_1e7' })
    }
  }
}
for (let off = 0; off < buf.length - 8; off++) {
  const ilat = buf.readInt32LE(off)
  if (ilat > 424840000 && ilat < 424860000) {
    const ilon = buf.readInt32LE(off + 4)
    if (ilon > 120700000 && ilon < 120730000) {
      broadLatHits.push({ off, lat: ilat/1e7, lon: ilon/1e7, enc: 'i32le_1e7' })
    }
  }
}
// uint16 scaled (lat-30)*1e4 = 12485034 → too big for uint16
// Try int16 ×1000 scaled from some base — unlikely but:
// lat 42.485 → base of 42 + fractional → store fractional as uint16 ×1e4?
// 0.485034 × 65536 = 31787 → uint16
// Nah, too speculative. Try differently: maybe it's fixed point 2 bytes int part + 2 bytes frac
// int16 BE for lat*100 = 4248 or lat*10 = 424
for (let off = 0; off < buf.length - 6; off++) {
  // Try lat stored as 3 bytes fixed (24-bit): 42.485034 × (2^24/90) = ?
  // Or: two int16s: 4248 (×100) and remainder
  const v = buf.readInt16BE(off)
  if (v === 4248) { // lat * 100 integer part
    const frac = buf.readUInt16BE(off + 2)
    const lat = v/100 + frac/1e6
    if (lat > 42.484 && lat < 42.487) {
      broadLatHits.push({ off, lat, lon: 0, enc: 'i16be_x100+frac' })
    }
  }
}

log(`Total broad GPS hits: ${broadLatHits.length}`)
const uniqueByOff = [...new Map(broadLatHits.map(h => [h.off, h])).values()]
log(`Unique offsets: ${uniqueByOff.length}`)
if (uniqueByOff.length > 0) {
  uniqueByOff.sort((a,b) => a.off - b.off)
  uniqueByOff.slice(0, 30).forEach(({off, lat, lon, enc}) => {
    const ctx = [...buf.slice(Math.max(0,off-4), off+20)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
    log(`  @${off} [${enc}]: lat=${lat.toFixed(6)} lon=${lon.toFixed(6)}  hex: ${ctx}`)
  })
  if (uniqueByOff.length > 30) log('  ...')

  // Strides between hits
  if (uniqueByOff.length > 2) {
    const strides = uniqueByOff.slice(1,40).map((h,i) => h.off - uniqueByOff[i].off)
    const strideCount = {}
    strides.forEach(s => strideCount[s] = (strideCount[s] || 0) + 1)
    const sorted = Object.entries(strideCount).sort((a,b) => b[1]-a[1])
    log(`\nStride frequency: ${sorted.slice(0,10).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
  }
} else {
  log('  NO HITS — GPS data uses a completely different encoding than any standard float/int format')
  log('  Need to try: nibble-swapped, BCD, or proprietary scaling')

  // Try BCD (Binary Coded Decimal) — each nibble encodes one decimal digit
  log('\n=== BCD scan for GPS (lat 42.48..., lon 12.07...) ===')
  // BCD lat 42.485034: bytes would be 0x42 0x48 0x50 0x34 (in pairs of hex digits = decimal digits)
  const bcdLat = [0x42, 0x48, 0x50, 0x34]  // 42 48 50 34 → 42.485034
  const bcdLon = [0x12, 0x07, 0x14, 0x02]  // 12 07 14 02 → 12.071402
  let bcdHits = 0
  for (let off = 0; off < buf.length - 8; off++) {
    if (buf[off] === bcdLat[0] && buf[off+1] === bcdLat[1]) {
      log(`  BCD lat partial @${off}: ${[...buf.slice(off,off+8)].map(b=>b.toString(16).padStart(2,'0')).join(' ')}`)
      if (++bcdHits > 10) break
    }
  }

  // Try nibble-swapped versions
  // 42 → 0x24, 48 → 0x84 (swap nibbles of each byte)
  const nibSwap = b => ((b & 0x0f) << 4) | (b >> 4)
  const nibLat = bcdLat.map(nibSwap)
  let nibHits = 0
  for (let off = 0; off < buf.length - 8; off++) {
    if (buf[off] === nibLat[0] && buf[off+1] === nibLat[1]) {
      log(`  Nibble-swapped lat partial @${off}: ${[...buf.slice(off,off+8)].map(b=>b.toString(16).padStart(2,'0')).join(' ')}`)
      if (++nibHits > 10) break
    }
  }
}

// Try RPM as uint16 anywhere in the file
log('\n\n=== RPM=6209 as uint16 (all offsets) ===')
const rpmBE = Buffer.allocUnsafe(2); rpmBE.writeUInt16BE(6209)
const rpmLE = Buffer.allocUnsafe(2); rpmLE.writeUInt16LE(6209)
const rpmHitsBE = [], rpmHitsLE = []
for (let off = 0; off < buf.length - 2; off++) {
  if (buf[off] === rpmBE[0] && buf[off+1] === rpmBE[1]) rpmHitsBE.push(off)
  if (buf[off] === rpmLE[0] && buf[off+1] === rpmLE[1]) rpmHitsLE.push(off)
}
log(`RPM 6209 uint16 BE: ${rpmHitsBE.length} hits — ${rpmHitsBE.slice(0,10).join(', ')}`)
log(`RPM 6209 uint16 LE: ${rpmHitsLE.length} hits — ${rpmHitsLE.slice(0,10).join(', ')}`)

// Try second RPM value (6361 from row 2) for cross-check
const rpm2BE = Buffer.allocUnsafe(2); rpm2BE.writeUInt16BE(6361)
const rpm2LE = Buffer.allocUnsafe(2); rpm2LE.writeUInt16LE(6361)
const rpm2HitsBE = [], rpm2HitsLE = []
for (let off = 0; off < buf.length - 2; off++) {
  if (buf[off] === rpm2BE[0] && buf[off+1] === rpm2BE[1]) rpm2HitsBE.push(off)
  if (buf[off] === rpm2LE[0] && buf[off+1] === rpm2LE[1]) rpm2HitsLE.push(off)
}
log(`RPM 6361 uint16 BE: ${rpm2HitsBE.length} hits — ${rpm2HitsBE.slice(0,10).join(', ')}`)
log(`RPM 6361 uint16 LE: ${rpm2HitsLE.length} hits — ${rpm2HitsLE.slice(0,10).join(', ')}`)

// Look for consecutive RPM pairs near each other (r1 followed by r2 within one record)
log('\nRPM1+RPM2 co-location (uint16 BE):')
let pairCount = 0
for (const off1 of rpmHitsBE) {
  for (const off2 of rpm2HitsBE) {
    if (off2 > off1 && off2 - off1 < 1000) {
      log(`  RPM1@${off1} RPM2@${off2} (gap=${off2-off1})`)
      if (++pairCount > 20) break
    }
  }
  if (pairCount > 20) break
}
if (pairCount === 0) {
  log('  No consecutive pair found for uint16 BE')
  // Try LE
  log('RPM1+RPM2 co-location (uint16 LE):')
  pairCount = 0
  for (const off1 of rpmHitsLE) {
    for (const off2 of rpm2HitsLE) {
      if (off2 > off1 && off2 - off1 < 1000) {
        log(`  RPM1@${off1} RPM2@${off2} (gap=${off2-off1})`)
        if (++pairCount > 20) break
      }
    }
    if (pairCount > 20) break
  }
}

// Also look for RPM3=6661 from row 3
const rpm3BE = Buffer.allocUnsafe(2); rpm3BE.writeUInt16BE(6661)
const rpm3LE = Buffer.allocUnsafe(2); rpm3LE.writeUInt16LE(6661)
const rpm3HitsBE = [], rpm3HitsLE = []
for (let off = 0; off < buf.length - 2; off++) {
  if (buf[off] === rpm3BE[0] && buf[off+1] === rpm3BE[1]) rpm3HitsBE.push(off)
  if (buf[off] === rpm3LE[0] && buf[off+1] === rpm3LE[1]) rpm3HitsLE.push(off)
}
log(`\nRPM 6661 uint16 BE: ${rpm3HitsBE.length} hits`)
log(`RPM 6661 uint16 LE: ${rpm3HitsLE.length} hits`)

// Find offsets where all three RPMs appear in sequence
log('\nSearching for 3 consecutive RPM values (6209, 6361, 6661) as uint16 BE:')
let tripleCount = 0
for (const off1 of rpmHitsBE.filter(o => o > 5000)) {
  for (const off2 of rpm2HitsBE) {
    const gap12 = off2 - off1
    if (gap12 > 0 && gap12 < 1000) {
      for (const off3 of rpm3HitsBE) {
        const gap23 = off3 - off2
        if (Math.abs(gap23 - gap12) < 20) {  // consistent stride
          log(`  @${off1}(6209) @${off2}(6361) @${off3}(6661) gaps: ${gap12}, ${gap23}`)
          const ctx = [...buf.slice(off1, off1+4)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
          log(`    Bytes at off1: ${ctx}`)
          tripleCount++
        }
      }
    }
  }
  if (tripleCount > 10) break
}
if (tripleCount === 0) {
  log('  No triple found for uint16 BE')
  log('Searching for 3 consecutive RPM values as uint16 LE:')
  tripleCount = 0
  for (const off1 of rpmHitsLE.filter(o => o > 5000)) {
    for (const off2 of rpm2HitsLE) {
      const gap12 = off2 - off1
      if (gap12 > 0 && gap12 < 1000) {
        for (const off3 of rpm3HitsLE) {
          const gap23 = off3 - off2
          if (Math.abs(gap23 - gap12) < 20) {
            log(`  @${off1}(6209) @${off2}(6361) @${off3}(6661) gaps: ${gap12}, ${gap23}`)
            tripleCount++
          }
        }
      }
    }
    if (tripleCount > 10) break
  }
}

// Final: look for the repeating pattern 39 XX XX XX 20 that was seen before
log('\n\n=== Hex dump: first 256 bytes where previous analysis saw repeating pattern ===')
// From prior analysis, data section started around byte 6000+
const dataStart = 6000
for (let off = dataStart; off < dataStart + 512; off += 16) {
  const slice = buf.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  log(`  ${off}: ${hex}  |${asc}|`)
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis9.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines to scripts/ocd-analysis9.txt`)
