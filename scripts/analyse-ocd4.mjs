import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); if (lines.length < 500) console.log(s) }

// Header uses: 0x20 + char byte for each character
// Extract raw header by stripping the 0x20 padding bytes
// Find the last byte in the file where this pattern applies

// First: decode the header as alternating (0x20, char) pairs
// Scan for the boundary where 0x20-padding pattern stops
log('=== Locating header/data boundary ===')
let boundary = 0
for (let off = 2; off < 30000; off += 2) {
  // In header region, every even byte should be 0x20
  let consecutive20 = 0
  for (let k = off; k < Math.min(off + 200, buf.length) - 1; k += 2) {
    if (buf[k] === 0x20) consecutive20++
    else break
  }
  // When the 0x20-padding pattern breaks for good, we've hit the data
  if (consecutive20 < 5 && off > 1000) {
    boundary = off
    log(`Boundary at byte ${off} — last reliable header byte ~${off - 10}`)
    break
  }
}

// Extract readable header content
log('\n=== Decoded header (stripping 0x20 pads) ===')
let headerText = ''
for (let off = 1; off < Math.min(boundary || 8000, buf.length); off += 2) {
  const b = buf[off]
  if (b >= 0x20 && b < 0x7f) headerText += String.fromCharCode(b)
  else if (b === 0x0a) headerText += '\n'
  else if (b > 0) headerText += `[${b.toString(16)}]`
}
log(headerText.substring(0, 3000))

// The actual binary data section — scan from boundary onward
const dataOff = boundary || 6000
log(`\n=== Scanning data section starting at byte ${dataOff} ===`)

// Look at byte distribution to understand encoding
const byteFreq = new Array(256).fill(0)
for (let i = dataOff; i < buf.length; i++) byteFreq[buf[i]]++
const totalBytes = buf.length - dataOff
log(`Data section size: ${totalBytes} bytes`)
log('Top-10 most common bytes in data section:')
byteFreq.map((count, byte) => ({byte, count}))
  .sort((a,b) => b.count - a.count)
  .slice(0, 10)
  .forEach(({byte, count}) => log(`  0x${byte.toString(16).padStart(2,'0')} (${byte}): ${count} times (${(count/totalBytes*100).toFixed(1)}%)`))

// Try reading data as a stream of (timestamp_ms: uint32BE, value: float32BE) pairs
log('\n=== Try: 8-byte records (uint32BE timestamp + float32BE value) ===')
let validRecs = 0
let prevTs = 0
for (let off = dataOff; off < Math.min(dataOff + 10000, buf.length) - 8; off += 8) {
  const ts = buf.readUInt32BE(off)
  const val = buf.readFloatBE(off + 4)
  if (ts > prevTs && ts < 7200000 && ts - prevTs < 500 && isFinite(val)) {
    log(`  @${off}: ts=${ts}ms val=${val.toFixed(3)}`)
    prevTs = ts; validRecs++
    if (validRecs > 15) break
  }
}
log(`Valid sequential recs: ${validRecs}`)

// Try: look for the string "lap" or similar lap marker in data section
log('\n=== Lap markers ("lap", "Lap", timestamps resetting to 0) ===')
for (let off = dataOff; off < buf.length - 4; off++) {
  if (buf[off] === 0x6c && buf[off+1] === 0x61 && buf[off+2] === 0x70) {
    log(`  "lap" at byte ${off}`)
  }
  if (buf[off] === 0x4c && buf[off+1] === 0x61 && buf[off+2] === 0x70) {
    log(`  "Lap" at byte ${off}`)
  }
}

// Look at first 256 bytes of data section in hex
log(`\n=== Hex dump: bytes ${dataOff} to ${dataOff+256} ===`)
for (let off = dataOff; off < dataOff + 256; off += 16) {
  const slice = buf.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  log(`  ${off}: ${hex}  |${asc}|`)
}

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis2.txt', lines.join('\n'))
console.log(`\nFull output saved (${lines.length} lines)`)
