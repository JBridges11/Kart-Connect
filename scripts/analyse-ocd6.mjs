import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

// Theory: every even byte (0,2,4...) is 0x20 padding, odd bytes are actual data
// Decode the entire file this way
const decoded = Buffer.allocUnsafe(Math.floor(buf.length / 2))
for (let i = 0; i < decoded.length; i++) decoded[i] = buf[i * 2 + 1]
log(`Decoded file length: ${decoded.length} bytes`)

// Search decoded file for GPS lat (42.0-42.6) as both float32 and float64 big-endian
log('\n=== Decoded file: GPS lat as double BE (42.0-42.6) ===')
let dbl_hits = 0
for (let off = 0; off < decoded.length - 16; off++) {
  const lat = decoded.readDoubleBE(off)
  if (lat > 42.0 && lat < 42.6) {
    const lon = decoded.readDoubleBE(off + 8)
    if (lon > 11.5 && lon < 12.5) {
      log(`  @${off}: lat=${lat.toFixed(6)} lon=${lon.toFixed(6)}`)
      if (++dbl_hits >= 20) { log('  ...'); break }
    }
  }
}

log('\n=== Decoded file: GPS lat as float32 BE (42.0-42.6) ===')
let f32_hits = 0
const gpsF32 = []
for (let off = 0; off < decoded.length - 8; off++) {
  const lat = decoded.readFloatBE(off)
  if (lat > 42.0 && lat < 42.6) {
    const lon = decoded.readFloatBE(off + 4)
    if (lon > 11.5 && lon < 12.5) {
      gpsF32.push(off)
      if (f32_hits < 30) log(`  @${off}: lat=${lat.toFixed(5)} lon=${lon.toFixed(5)}`)
      f32_hits++
    }
  }
}
log(`Total float32 GPS hits in decoded: ${f32_hits}`)

// Check strides between GPS hits in decoded
if (gpsF32.length > 2) {
  const strides = gpsF32.slice(1, 30).map((o, i) => o - gpsF32[i])
  log(`Strides: ${[...new Set(strides)].sort((a,b)=>a-b).join(', ')}`)
}

// Try un-decoded file at EVERY byte offset for float32 GPS
log('\n=== Raw file: GPS lat as float32 BE at EVERY byte offset (42.0-42.6, lon 11.5-12.5) ===')
let raw_hits = 0
const rawGps = []
for (let off = 0; off < buf.length - 8; off++) {
  const lat = buf.readFloatBE(off)
  if (lat > 42.0 && lat < 42.6) {
    const lon = buf.readFloatBE(off + 4)
    if (lon > 11.5 && lon < 12.5) {
      rawGps.push(off)
      if (raw_hits < 30) log(`  @${off}: lat=${lat.toFixed(5)} lon=${lon.toFixed(5)}`)
      raw_hits++
    }
  }
}
log(`Total raw float32 GPS hits: ${raw_hits}`)
if (rawGps.length > 2) {
  const strides = rawGps.slice(1, 30).map((o,i) => o - rawGps[i])
  log(`Raw strides: ${[...new Set(strides)].sort((a,b)=>a-b).join(', ')}`)
}

// Show first 64 bytes of decoded file
log('\n=== First 128 bytes of decoded file (hex) ===')
for (let off = 0; off < 128; off += 16) {
  const slice = decoded.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  log(`  ${off}: ${hex}  |${asc}|`)
}

// Find byte frequency in decoded
const freq = new Array(256).fill(0)
for (let i = 0; i < decoded.length; i++) freq[decoded[i]]++
log('\nTop 10 bytes in DECODED file:')
freq.map((c,b)=>({b,c})).sort((a,x)=>x.c-a.c).slice(0,10)
  .forEach(({b,c})=>log(`  0x${b.toString(16).padStart(2,'0')}: ${c} (${(c/decoded.length*100).toFixed(1)}%)`))

// Save decoded file for manual inspection
writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-decoded.bin', decoded)
log('\nDecoded binary saved to scripts/ocd-decoded.bin')
writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis4.txt', lines.join('\n'))
