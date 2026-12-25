import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const out = []
const log = s => { out.push(s); console.log(s) }

// Find where the text header ends: last occurrence of readable text before a long run of binary
// Strategy: scan in 256-byte windows, count printable ASCII bytes
log('=== Finding header/data boundary ===')
let dataStart = 0
for (let off = 0; off < Math.min(20000, buf.length) - 256; off += 64) {
  let printable = 0
  for (let k = 0; k < 256; k++) {
    const b = buf[off + k]
    if ((b >= 0x20 && b < 0x7f) || b === 0x00 || b === 0x0a || b === 0x0d) printable++
  }
  const ratio = printable / 256
  if (ratio < 0.3 && off > 1000) {
    dataStart = off
    log(`Header ends / data begins around byte ${off} (printable ratio dropped to ${ratio.toFixed(2)})`)
    break
  }
}

// Scan the full file for all valid GPS lat/lon pairs (BE doubles, lat 42.0-42.6, lon 12.0-12.4)
log('\n=== All valid GPS lat/lon pairs in file ===')
const gpsPoints = []
for (let off = dataStart; off < buf.length - 16; off += 8) {
  const lat = buf.readDoubleBE(off)
  const lon = buf.readDoubleBE(off + 8)
  if (lat > 42.0 && lat < 42.6 && lon > 11.8 && lon < 12.5) {
    gpsPoints.push({ off, lat, lon })
  }
}
log(`Found ${gpsPoints.length} GPS pairs`)
if (gpsPoints.length > 0) {
  // Show first 10 and last 5
  gpsPoints.slice(0, 10).forEach(p => log(`  @${p.off}: lat=${p.lat.toFixed(6)} lon=${p.lon.toFixed(6)}`))
  if (gpsPoints.length > 10) {
    log('  ...')
    gpsPoints.slice(-5).forEach(p => log(`  @${p.off}: lat=${p.lat.toFixed(6)} lon=${p.lon.toFixed(6)}`))
  }
  // Find the stride between consecutive GPS points
  if (gpsPoints.length > 2) {
    const strides = []
    for (let i = 1; i < Math.min(20, gpsPoints.length); i++) {
      strides.push(gpsPoints[i].off - gpsPoints[i-1].off)
    }
    log(`\nGPS point strides (byte gaps): ${[...new Set(strides)].sort((a,b)=>a-b).join(', ')}`)
    const mode = strides.sort((a,b) => strides.filter(x=>x===b).length - strides.filter(x=>x===a).length)[0]
    log(`Most common stride: ${mode} bytes`)
  }
}

// Look for monotonically increasing timestamp sequences (uint32 BE or LE, range 0-9,000,000 ms for 2.5hr session)
log('\n=== Searching for timestamp sequences (monotonic uint32, 0-9M ms range) ===')
let tsFound = false
for (let off = dataStart; off < Math.min(dataStart + 50000, buf.length) - 20; off += 4) {
  const t0 = buf.readUInt32BE(off)
  const t1 = buf.readUInt32BE(off + 4)
  const t2 = buf.readUInt32BE(off + 8)
  const t3 = buf.readUInt32BE(off + 12)
  // Check if we have a monotonically increasing sequence within session bounds (0-3,600,000 ms = 1hr)
  if (t0 < 3600000 && t1 > t0 && t1 - t0 < 1000 && t2 > t1 && t2 - t1 < 1000 && t3 > t2 && t3 - t2 < 1000) {
    log(`  Timestamp seq at byte ${off}: ${t0} ${t1} ${t2} ${t3} (diffs: ${t1-t0} ${t2-t1} ${t3-t2} ms)`)
    tsFound = true
    // Scan how far this runs
    let count = 4, prev = t3, maxOff = off + 16
    while (maxOff < buf.length - 4) {
      const tn = buf.readUInt32BE(maxOff)
      if (tn <= prev || tn - prev > 2000) break
      prev = tn; count++; maxOff += 4
    }
    log(`    Runs for ${count} values ending at byte ${maxOff}, stride ~${Math.round((t3-t0)/3)} ms`)
    if (count > 5) break
  }
}

// Try same with LE timestamps
if (!tsFound) {
  log('\n=== Trying LE timestamps ===')
  for (let off = dataStart; off < Math.min(dataStart + 50000, buf.length) - 16; off += 4) {
    const t0 = buf.readUInt32LE(off)
    const t1 = buf.readUInt32LE(off + 4)
    const t2 = buf.readUInt32LE(off + 8)
    const t3 = buf.readUInt32LE(off + 12)
    if (t0 < 3600000 && t1 > t0 && t1 - t0 < 1000 && t2 > t1 && t2 - t1 < 1000 && t3 > t2 && t3 - t2 < 1000) {
      log(`  LE Timestamp seq at byte ${off}: ${t0} ${t1} ${t2} ${t3} (diffs: ${t1-t0} ${t2-t1} ${t3-t2} ms)`)
      break
    }
  }
}

// Look for RPM-range values (5000-17000) as float32 BE spread through data section
log('\n=== RPM candidates (float32 BE 5000-17000) - first 30 hits in data section ===')
let rpmHits = 0
const rpmPositions = []
for (let off = dataStart; off < buf.length - 4; off++) {
  const v = buf.readFloatBE(off)
  if (v > 5000 && v < 17000 && isFinite(v)) {
    rpmPositions.push(off)
    if (rpmHits < 30) log(`  @${off}: ${v.toFixed(0)}`)
    rpmHits++
  }
}
log(`Total RPM candidates: ${rpmHits}`)
if (rpmPositions.length > 2) {
  const rpmStrides = []
  for (let i = 1; i < Math.min(20, rpmPositions.length); i++) rpmStrides.push(rpmPositions[i] - rpmPositions[i-1])
  log(`RPM strides: ${[...new Set(rpmStrides)].sort((a,b)=>a-b).join(', ')}`)
}

// Show raw hex of first 128 bytes of data section
log(`\n=== Raw hex at data start (${dataStart}) ===`)
for (let off = dataStart; off < dataStart + 128; off += 16) {
  const slice = buf.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  log(`  ${off}: ${hex}  |${asc}|`)
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis.txt', out.join('\n'))
log('\nFull output also saved to scripts/ocd-analysis.txt')
