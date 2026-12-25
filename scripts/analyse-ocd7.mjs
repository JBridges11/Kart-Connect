import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

// The decoded file confirmed: binary values are stored raw within the encoded text stream.
// Strategy: scan the DECODED file for actual session data.
const decoded = Buffer.allocUnsafe(Math.floor(buf.length / 2))
for (let i = 0; i < decoded.length; i++) decoded[i] = buf[i * 2 + 1]

// The decoded file header starts with the channel definitions.
// Find where the header ends by looking for session data markers.
// After channels, there should be session metadata text then binary data blocks.

// First: find "Viterbo" in decoded file (track name)
log('=== Finding session metadata in decoded file ===')
for (let off = 0; off < decoded.length - 10; off++) {
  if (decoded[off] === 0x56 && decoded[off+1] === 0x69 && decoded[off+2] === 0x74) {
    const s = decoded.slice(off, off+20).toString('ascii').replace(/[^\x20-\x7e]/g, '.')
    log(`  "Vit..." at decoded byte ${off}: ${s}`)
  }
}

// Find "426102" (the session filename seen earlier) in decoded
log('\n=== Session filename "4261020" in decoded ===')
const needle = Buffer.from('4261020', 'ascii')
for (let off = 0; off < decoded.length - needle.length; off++) {
  if (decoded[off] === needle[0] && decoded.slice(off, off + needle.length).equals(needle)) {
    log(`  Found at decoded byte ${off}`)
    // Show surrounding context
    const ctx = decoded.slice(Math.max(0, off-20), off+80).toString('latin1').replace(/[^\x20-\x7e]/g, '.')
    log(`  Context: ${ctx}`)
  }
}

// After finding the metadata section, look for the data section start.
// Data section likely starts after all text metadata.
// Look for large blocks with no 0x20 bytes (pure binary).
log('\n=== Finding binary data blocks in decoded file (windows with <5% 0x20) ===')
const WIN = 256
for (let off = 1000; off < decoded.length - WIN; off += WIN/2) {
  let count20 = 0
  for (let k = 0; k < WIN; k++) if (decoded[off+k] === 0x20) count20++
  if (count20 / WIN < 0.05) {
    log(`  Binary block at decoded byte ${off} (${(count20/WIN*100).toFixed(1)}% 0x20)`)
    // Show the block
    const hex = [...decoded.slice(off, off+32)].map(b => b.toString(16).padStart(2,'0')).join(' ')
    log(`  ${hex}`)
    // Check if this could be GPS doubles
    const lat = decoded.readDoubleBE(off)
    const lon = decoded.readDoubleBE(off + 8)
    if (lat > 30 && lat < 60) log(`  -> Possible lat: ${lat.toFixed(6)}, lon: ${lon.toFixed(6)}`)
    // Check if float32 RPM
    for (let k = 0; k < 8; k++) {
      const rpm = decoded.readFloatBE(off + k)
      if (rpm > 5000 && rpm < 17000) log(`  -> RPM candidate @+${k}: ${rpm.toFixed(0)}`)
    }
  }
}

// Also: scan decoded file for ALL GPS doubles (any lat 30-70, lon -20 to 50 = Europe)
log('\n=== All European GPS coords in decoded file (lat 30-70, lon -20 to 50, doubles BE) ===')
let gps_count = 0
const gps_offsets = []
for (let off = 0; off < decoded.length - 16; off++) {
  const lat = decoded.readDoubleBE(off)
  if (lat > 30 && lat < 70) {
    const lon = decoded.readDoubleBE(off + 8)
    if (lon > -20 && lon < 50) {
      gps_offsets.push({off, lat, lon})
      if (gps_count < 40) log(`  @${off}: lat=${lat.toFixed(5)} lon=${lon.toFixed(5)}`)
      gps_count++
    }
  }
}
log(`Total GPS-range doubles: ${gps_count}`)
if (gps_offsets.length > 2) {
  const strides = gps_offsets.slice(1, 30).map((g,i) => g.off - gps_offsets[i].off)
  log(`Strides: ${[...new Set(strides)].sort((a,b)=>a-b).join(', ')}`)
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis5.txt', lines.join('\n'))
