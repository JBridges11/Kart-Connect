import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
const byteLen = buf.length

// Print bytes 4370-4550 in detail to understand the GPS coordinates in the header
console.log('=== Bytes 4370-4550 (around "Viterbo GPS" + GPS coordinates) ===')
for (let i = 4370; i < 4550; i += 16) {
  const hex = []
  for (let j = 0; j < 16 && i+j < byteLen; j++) {
    hex.push(view.getUint8(i+j).toString(16).padStart(2,'0'))
  }
  console.log(`${i.toString().padStart(5)}: ${hex.join(' ')}`)
}

console.log('\n=== Float64 BE pairs from 4390 to 4490 ===')
for (let off = 4390; off < 4490; off += 8) {
  const v = view.getFloat64(off, false)
  console.log(`  off=${off}: ${isFinite(v) ? v.toFixed(10) : 'NaN'}`)
}

console.log('\n=== All float64 pairs (lat, lon) from 4390-4490 ===')
for (let off = 4390; off <= 4490; off += 2) {
  const lat = view.getFloat64(off, false)
  const lon = view.getFloat64(off + 8, false)
  if (isFinite(lat) && lat > 42 && lat < 43 && isFinite(lon) && lon > 11 && lon < 13) {
    console.log(`  off=${off}: lat=${lat.toFixed(8)}, lon=${lon.toFixed(8)}`)
  }
}

// What is the structure? Let's see more context
console.log('\n=== UTF-16 context around offset 4374 ===')
// Try to decode from 4350 onwards
let off = 4350
while (off < 4540) {
  const c = view.getUint16(off, false)
  if (c > 0x20 && c < 0x7F) {
    let s = ''
    let i = 0
    while (off + i * 2 + 1 < byteLen) {
      const ch = view.getUint16(off + i * 2, false)
      if (ch === 0 || ch < 0x20 || ch > 0x7E) { i++; break }
      s += String.fromCharCode(ch)
      i++
    }
    if (s.length >= 2) console.log(`  off=${off}: string "${s}" (${i} chars, ends at ${off + i*2})`)
    off += i * 2
  } else {
    off += 2
  }
}

// Show what's between the 4 GPS coordinate pairs
console.log('\n=== Data between GPS coordinate pairs ===')
// Pairs at 4404, 4424, 4444, 4464 (each is lat+lon = 16 bytes)
const pairs = [
  { off: 4404, lat: view.getFloat64(4404, false), lon: view.getFloat64(4412, false) },
  { off: 4424, lat: view.getFloat64(4424, false), lon: view.getFloat64(4432, false) },
  { off: 4444, lat: view.getFloat64(4444, false), lon: view.getFloat64(4452, false) },
  { off: 4464, lat: view.getFloat64(4464, false), lon: view.getFloat64(4472, false) },
]
console.log('GPS marks found in header:')
pairs.forEach((p, i) => {
  if (isFinite(p.lat) && isFinite(p.lon)) {
    console.log(`  Mark ${i+1}: lat=${p.lat.toFixed(8)}, lon=${p.lon.toFixed(8)} (offset ${p.off})`)
  }
})

// What comes before the first GPS pair? Check bytes 4380-4405
console.log('\nBytes 4380-4410 (immediately before first GPS pair):')
for (let i = 4380; i < 4410; i++) {
  process.stdout.write(view.getUint8(i).toString(16).padStart(2,'0') + ' ')
}
console.log('')

// How many marks are there? Check if there are more after 4464
console.log('\nFloat64 values from offset 4480 onwards:')
for (let off = 4480; off < 4560; off += 8) {
  const v = view.getFloat64(off, false)
  console.log(`  off=${off}: ${isFinite(v) ? v.toFixed(8) : 'NaN/Inf'}`)
}

// What is offset 3846 (had 65535 = 0xFFFF)?
// That was in the header scan's candidates - let's see what structure is there
console.log('\n=== What is the repeated 0xFFFF block at offset 3840? ===')
// Find "GPS Distance" string and look at what follows
const gdist = []
for (let i = 0; i < 5000 - 24; i += 2) {
  const c0 = view.getUint16(i, false)
  const c1 = view.getUint16(i+2, false)
  const c2 = view.getUint16(i+4, false)
  if (c0 === 0x0047 && c1 === 0x0050 && c2 === 0x0053) {  // "GPS"
    let s = ''
    let j = 0
    while (i + j * 2 + 1 < byteLen) {
      const ch = view.getUint16(i + j * 2, false)
      if (ch === 0) break
      s += String.fromCharCode(ch)
      j++
    }
    gdist.push({ off: i, str: s })
    i += j * 2
  }
}
console.log('GPS* strings in header:', gdist.map(g => `off=${g.off}: "${g.str}"`).join(', '))

// Also check what's right after "GPS Distance" / "GPS Dst" string sections
const gpsDistOff = 3712  // from the UTF-16 scanner: "GPS Distance" at 3712
console.log(`\nBytes after "GPS Distance" at 3712-3960:`)
for (let i = 3712; i < 3960; i += 16) {
  const hex = []
  for (let j = 0; j < 16 && i+j < byteLen; j++) {
    hex.push(view.getUint8(i+j).toString(16).padStart(2,'0'))
  }
  console.log(`${i.toString().padStart(5)}: ${hex.join(' ')}`)
}
