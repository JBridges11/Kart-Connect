import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

// Find TRUE end of header: scan for where (0x20, char) alternating pattern DEFINITIVELY stops
// and binary data takes over — look for 16-byte windows with zero 0x20 bytes
log('=== True header boundary scan ===')
let trueDataStart = 0
for (let off = 2000; off < buf.length - 64; off++) {
  // Count 0x20 bytes in next 32 bytes
  let count20 = 0
  for (let k = 0; k < 32; k++) if (buf[off + k] === 0x20) count20++
  if (count20 === 0) {
    trueDataStart = off
    log(`True binary data starts at byte ${off}`)
    break
  }
}

// Also find the header end by looking for where text strings definitively end
// Scan backwards from data start to find last readable text
log(`Header likely ends at byte ~${trueDataStart}`)

// Try GPS as float32 BE (4 bytes, lat 42.0-42.6)
log('\n=== GPS lat as float32 BE (42.0-42.6) — first 30 hits ===')
const gpsFloat32 = []
for (let off = trueDataStart; off < buf.length - 8; off++) {
  const lat = buf.readFloatBE(off)
  if (lat > 42.0 && lat < 42.6) {
    const lon = buf.readFloatBE(off + 4)
    if (lon > 11.5 && lon < 12.5) {
      gpsFloat32.push(off)
      if (gpsFloat32.length <= 30) log(`  @${off}: lat=${lat.toFixed(5)} lon=${lon.toFixed(5)}`)
    }
  }
}
log(`Total float32 GPS hits: ${gpsFloat32.length}`)

// Check stride
if (gpsFloat32.length > 2) {
  const strides = gpsFloat32.slice(1, 20).map((off, i) => off - gpsFloat32[i])
  const strideSet = [...new Set(strides)].sort((a,b)=>a-b)
  log(`GPS float32 strides: ${strideSet.join(', ')}`)
}

// Check total span of GPS float32 data to infer record count
if (gpsFloat32.length > 10) {
  const span = gpsFloat32[gpsFloat32.length-1] - gpsFloat32[0]
  const mode = gpsFloat32.slice(1,50).map((o,i) => o-gpsFloat32[i]).sort((a,b)=>
    gpsFloat32.filter(x=>x===b).length - gpsFloat32.filter(x=>x===a).length)[0]
  log(`GPS span: ${span} bytes, estimated records: ~${gpsFloat32.length}`)
}

// Look at the hex around the true data start
log(`\n=== Hex around byte ${trueDataStart} (±64 bytes) ===`)
const showFrom = Math.max(0, trueDataStart - 64)
for (let off = showFrom; off < trueDataStart + 128; off += 16) {
  const slice = buf.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  const marker = off >= trueDataStart ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}  |${asc}|`)
}

// Now with the data start found, check if data is channel-block format
// by checking if there are large contiguous regions of float32 GPS values
if (gpsFloat32.length > 100) {
  log('\n=== Contiguous GPS block analysis ===')
  // Find the biggest contiguous run of float32 GPS values
  let runStart = gpsFloat32[0], runEnd = gpsFloat32[0], maxRun = 0, maxRunStart = 0, maxRunEnd = 0
  for (let i = 1; i < gpsFloat32.length; i++) {
    const stride = gpsFloat32[i] - gpsFloat32[i-1]
    if (stride <= 200) {
      runEnd = gpsFloat32[i]
    } else {
      const runLen = runEnd - runStart
      if (runLen > maxRun) { maxRun = runLen; maxRunStart = runStart; maxRunEnd = runEnd }
      runStart = gpsFloat32[i]; runEnd = gpsFloat32[i]
    }
  }
  log(`Biggest contiguous GPS block: bytes ${maxRunStart} to ${maxRunEnd} (${maxRun} bytes)`)
  const estSamples = Math.round(maxRun / 4) // if 4-byte floats
  log(`Estimated GPS samples in that block: ~${estSamples}`)
}

// Try to find monotonic time channel — scan for float32 or doubles that start near 0
// and increase steadily (timestamps in seconds)
log('\n=== Searching for time-channel (0 to 3600s, monotonically increasing float32) ===')
for (let off = trueDataStart; off < Math.min(trueDataStart + 200000, buf.length) - 16; off += 4) {
  const t0 = buf.readFloatBE(off)
  const t1 = buf.readFloatBE(off + 4)
  const t2 = buf.readFloatBE(off + 8)
  const t3 = buf.readFloatBE(off + 12)
  if (t0 >= 0 && t0 < 0.1 && t1 > t0 && t1 < 2 && t2 > t1 && t3 > t2 && (t3-t0) < 1.0) {
    log(`  Time seq at ${off}: ${t0.toFixed(4)} ${t1.toFixed(4)} ${t2.toFixed(4)} ${t3.toFixed(4)} s (step ~${((t3-t0)/3).toFixed(4)}s)`)
    break
  }
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis3.txt', lines.join('\n'))
log(`\nSaved to scripts/ocd-analysis3.txt`)
