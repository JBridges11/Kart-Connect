import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

log(`File: ${buf.length} bytes\n`)

// Known confirmed hits (float64 BE, row 1 of CSV):
//   temp2=255.52  @ 340008
//   alt=321.159   @ 595563  (actually decodes to ~321.04)
// Known: Int_Temp ≈ 25.5 values appear at byte 6000+ in 16-byte records

// === STEP 1: Understand the 16-byte record at 6000+ ===
log('=== 16-byte record analysis at byte 6000 ===')
log('Each record: [4 bytes unknown] [float64 BE ~25.5] [4 bytes unknown]')
// Show first 5 records
for (let i = 0; i < 20; i++) {
  const off = 6000 + i * 16
  const b0_3 = [...buf.slice(off, off+4)].map(x=>x.toString(16).padStart(2,'0')).join(' ')
  const f64 = buf.readDoubleBE(off + 4)
  const b12_15 = [...buf.slice(off+12, off+16)].map(x=>x.toString(16).padStart(2,'0')).join(' ')
  log(`  @${off}: [${b0_3}] f64=${f64.toFixed(4)} [${b12_15}]`)
}

// === STEP 2: Check what bytes 0-3 and 12-15 actually are ===
// Maybe bytes 0-3 are a uint32 timestamp in ms or us
log('\n=== bytes 0-3 of records at 6000+ (as uint32 LE and BE) ===')
for (let i = 0; i < 10; i++) {
  const off = 6000 + i * 16
  const be = buf.readUInt32BE(off)
  const le = buf.readUInt32LE(off)
  log(`  @${off}: BE=${be} LE=${le} hex=[${[...buf.slice(off,off+4)].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
}
log('=== bytes 12-15 of records at 6000+ ===')
for (let i = 0; i < 10; i++) {
  const off = 6000 + i * 16
  const be = buf.readUInt32BE(off+12)
  const le = buf.readUInt32LE(off+12)
  log(`  @${off+12}: BE=${be} LE=${le} hex=[${[...buf.slice(off+12,off+16)].map(x=>x.toString(16).padStart(2,'0')).join(' ')}]`)
}

// === STEP 3: Find where this 16-byte/float64 block started (go backwards from 6000) ===
log('\n=== Walking backwards from 6000 to find block start ===')
let blockStart = 6000
for (let off = 6000; off >= 3000; off -= 16) {
  const f64 = buf.readDoubleBE(off + 4)
  if (f64 < 20 || f64 > 35) {
    log(`  Block starts at ~${off + 16} (f64=${f64.toFixed(4)} at ${off} is out of range)`)
    blockStart = off + 16
    break
  }
}
log(`  Block start estimate: ${blockStart}`)
// Also show what's just before blockStart
log('  Bytes just before block start:')
for (let off = blockStart - 64; off < blockStart; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  log(`    ${off}: ${hex}  |${asc}|`)
}

// === STEP 4: Scan forward from blockStart to find the block end ===
log('\n=== Scanning Int_Temp block for end (value goes out of 20-40 range) ===')
let blockEnd = blockStart
let recordCount = 0
for (let off = blockStart; off < buf.length - 16; off += 16) {
  const f64 = buf.readDoubleBE(off + 4)
  if (f64 < 20 || f64 > 40) {
    blockEnd = off
    log(`  Block ends at ~${off} (f64=${f64.toFixed(4)})`)
    log(`  Total records in Int_Temp block: ${(off - blockStart) / 16}`)
    recordCount = (off - blockStart) / 16
    break
  }
}
log(`  Int_Temp block: bytes ${blockStart} to ${blockEnd}, size=${blockEnd-blockStart} bytes, ${recordCount} records`)

// === STEP 5: What comes right after the Int_Temp block? ===
log('\n=== 128 bytes after Int_Temp block ends ===')
for (let off = blockEnd; off < blockEnd + 256; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  // Try to read float64 at bytes 4-11
  const f64 = buf.readDoubleBE(off + 4)
  log(`  ${off}: ${hex}  |${asc}| f64@+4=${f64.toFixed(3)}`)
}

// === STEP 6: Examine the area around the temp2 hit (340008) ===
log('\n=== Hex ±64 bytes around temp2=255.52 hit @340008 ===')
// First check 16-byte alignment: is 340008 aligned to 16?
const base340 = 340008 - (340008 % 16)
log(`  16-byte alignment base: ${base340} (340008 % 16 = ${340008 % 16})`)
for (let off = base340 - 48; off < base340 + 96; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const f64a = buf.readDoubleBE(off)     // try float64 starting at byte 0
  const f64b = buf.readDoubleBE(off+4)  // try float64 starting at byte 4
  const marker = off === base340 ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}  f64@+0=${f64a.toFixed(3)} f64@+4=${f64b.toFixed(3)}`)
}

// If temp2 block starts right after Int_Temp block:
// Int_Temp block size ÷ 16 * bytes-per-record = channel jump
log('\n=== Probing: block before temp2@340008 for Int_Temp values (walk back) ===')
let foundTemp2BlockStart = false
for (let off = 340008; off >= 330000; off -= 16) {
  const f64a = buf.readDoubleBE(off)
  const f64b = buf.readDoubleBE(off + 4)
  if ((f64a > 240 && f64a < 270) || (f64b > 240 && f64b < 270)) {
    // still looks like temp2 range
    if (!foundTemp2BlockStart) {
      log(`  Scanning backwards from 340008... still finding temp2-range values at ${off}`)
      foundTemp2BlockStart = false
    }
  }
}

// Walk backwards from 340008 to find where this temp2 block starts
log('\n=== Walking backwards from 340008 to find temp2 block start ===')
let temp2BlockStart = 340008
for (let off = 340008; off >= 100000; off -= 16) {
  const f64a = buf.readDoubleBE(off + 4)
  if (f64a < 200 || f64a > 360) {
    log(`  Different channel at ${off}: f64@+4=${f64a.toFixed(3)}`)
    log(`  temp2 block starts at: ${off + 16}`)
    temp2BlockStart = off + 16
    break
  }
}
log(`  temp2 block start estimate: ${temp2BlockStart}`)
log(`  Gap from Int_Temp block start (${blockStart}): ${temp2BlockStart - blockStart} bytes`)
log(`  Gap / 16 = ${(temp2BlockStart - blockStart) / 16} records`)

// === STEP 7: How many records in temp2 block? (walk forward from 340008) ===
log('\n=== Walking forward from temp2@340008 to find block end ===')
for (let off = 340008 + 16; off < 400000; off += 16) {
  const f64 = buf.readDoubleBE(off + 4)
  if (f64 < 200 || f64 > 360) {
    const blockSz = off - temp2BlockStart
    log(`  temp2 block ends at ~${off}: f64=${f64.toFixed(3)}`)
    log(`  temp2 block size: ${blockSz} bytes, ${blockSz/16} records`)
    break
  }
}

// === STEP 8: Examine alt block around @595563 ===
log('\n=== Hex ±32 bytes around alt=321 hit @595563 ===')
const base595 = 595563 - (595563 % 16)
log(`  16-byte alignment base: ${base595} (595563 % 16 = ${595563 % 16})`)
for (let off = base595 - 32; off < base595 + 80; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const f64a = buf.readDoubleBE(off + 4)
  const marker = off === base595 ? '>>>' : '   '
  log(`${marker} ${off}: ${hex}  f64@+4=${f64a.toFixed(3)}`)
}

// Walk backwards from alt hit to find alt block start
log('\n=== Walking backwards from 595563 for alt block start ===')
let altBlockStart = 595563
for (let off = 595563; off >= 500000; off -= 16) {
  const f64 = buf.readDoubleBE(off + 4)
  if (f64 < 290 || f64 > 380) {
    log(`  alt block starts at: ${off + 16}, prev value = ${f64.toFixed(3)}`)
    altBlockStart = off + 16
    break
  }
}
log(`  alt block start: ${altBlockStart}`)
log(`  Gap from temp2 block start: ${altBlockStart - temp2BlockStart} bytes`)
log(`  Gap from Int_Temp block start: ${altBlockStart - blockStart} bytes`)
log(`  If uniform block size: block_size = ${(altBlockStart - blockStart) / 2} (÷2)`)

// === STEP 9: Try to figure out channel order ===
// Based on CSV headers: Time_s, Int_Temp, RPM, Temp_1, Temp_2, Lat, Lon, Alt, GPS_Spd, Heading, PDOP, HDOP, VDOP, Str_Ang, Brk_Prs, RPM_unfilt, GPS_LonAcc, VertAcc, GPS_LatAcc, GPS_Dst, Voltage
// Known: Int_Temp block starts at ~6000, temp2 block starts at ~?, alt block at ~?
log('\n=== Summary ===')
log(`Int_Temp block: start=${blockStart}, records=${recordCount}`)
log(`temp2 block: start=${temp2BlockStart}`)
log(`alt block: start=${altBlockStart}`)

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis10.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines.`)
