import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const decoded = Buffer.allocUnsafe(Math.floor(buf.length / 2))
for (let i = 0; i < decoded.length; i++) decoded[i] = buf[i * 2 + 1]

const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

// Tight Viterbo bounds: lat 42.45-42.52, lon 12.05-12.10
// Scan raw file for precise Viterbo GPS doubles
log('=== Raw file: tight Viterbo GPS doubles (lat 42.45-42.52, lon 12.05-12.10) ===')
const viterboGps = []
for (let off = 0; off < buf.length - 16; off++) {
  const lat = buf.readDoubleBE(off)
  if (lat > 42.45 && lat < 42.52) {
    const lon = buf.readDoubleBE(off + 8)
    if (lon > 12.05 && lon < 12.10) {
      viterboGps.push({ off, lat, lon })
    }
  }
}
log(`Total precise Viterbo GPS hits in raw file: ${viterboGps.length}`)
viterboGps.slice(0, 20).forEach(p => log(`  @${p.off}: lat=${p.lat.toFixed(6)} lon=${p.lon.toFixed(6)}`))
if (viterboGps.length > 20) {
  log('  ...')
  viterboGps.slice(-5).forEach(p => log(`  @${p.off}: lat=${p.lat.toFixed(6)} lon=${p.lon.toFixed(6)}`))
}
if (viterboGps.length > 2) {
  const strides = viterboGps.slice(1,30).map((g,i) => g.off - viterboGps[i].off)
  const uniq = [...new Set(strides)].sort((a,b)=>a-b)
  log(`Strides: ${uniq.join(', ')}`)
  log(`Span: ${viterboGps[viterboGps.length-1].off} - ${viterboGps[0].off} = ${viterboGps[viterboGps.length-1].off - viterboGps[0].off} bytes`)
}

// Same in decoded file
log('\n=== Decoded file: tight Viterbo GPS doubles ===')
const vitDec = []
for (let off = 0; off < decoded.length - 16; off++) {
  const lat = decoded.readDoubleBE(off)
  if (lat > 42.45 && lat < 42.52) {
    const lon = decoded.readDoubleBE(off + 8)
    if (lon > 12.05 && lon < 12.10) {
      vitDec.push({ off, lat, lon })
    }
  }
}
log(`Total: ${vitDec.length}`)
vitDec.slice(0,20).forEach(p => log(`  @${p.off}: lat=${p.lat.toFixed(6)} lon=${p.lon.toFixed(6)}`))
if (vitDec.length > 2) {
  const strides = vitDec.slice(1,20).map((g,i) => g.off - vitDec[i].off)
  log(`Strides: ${[...new Set(strides)].sort((a,b)=>a-b).join(', ')}`)
}

// Look at bytes immediately around first session metadata (decoded byte 2187)
// to understand the binary data layout right after text header
log('\n=== Decoded file hex: bytes 2050-2450 (around session metadata) ===')
for (let off = 2050; off < 2450; off += 16) {
  const slice = decoded.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  log(`  ${off}: ${hex}  |${asc}|`)
}

// Look at what comes AFTER the session filename (decoded byte 2328 + len)
log('\n=== Decoded file hex: bytes 2380-2700 (after session metadata, start of data?) ===')
for (let off = 2380; off < 2700; off += 16) {
  const slice = decoded.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  // Try to read as doubles
  if (off + 8 <= decoded.length) {
    const v = decoded.readDoubleBE(off)
    const v2 = decoded.readFloatBE(off)
    log(`  ${off}: ${hex}  |${asc}| d=${v.toFixed(4)} f32=${v2.toFixed(3)}`)
  }
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis6.txt', lines.join('\n'))
log('\nSaved.')
