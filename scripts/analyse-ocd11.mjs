import { readFileSync, writeFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')
const lines = []
const log = s => { lines.push(String(s)); console.log(s) }

log(`File: ${buf.length} bytes\n`)

// KEY HYPOTHESIS:
// At byte 4736 there's a 16-byte channel metadata block, then 456 × 16-byte records for Int_Temp.
// 0x01C8 = 456 appears at bytes 4746-4747 (record count).
// After each N-record channel block, another 16-byte metadata + data block follows.

// Step 1: Dump bytes 4720-4780 to understand the metadata format
log('=== Bytes 4720-4800 (last header bytes + first channel metadata) ===')
for (let off = 4720; off < 4800; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  // Decode as various types
  const u32be_0 = buf.readUInt32BE(off)
  const u32le_0 = buf.readUInt32LE(off)
  const u16_8 = buf.readUInt16BE(off+8)
  const u16_10 = buf.readUInt16BE(off+10)
  log(`  ${off}: ${hex}  |${asc}|  u32be@0=${u32be_0} u16be@8=${u16_8} u16be@10=${u16_10}`)
}

// Step 2: Check if 0x01C8 (=456) really appears there
log('\n=== Looking for 0x01C8 (=456) near byte 4736 ===')
for (let off = 4730; off < 4760; off++) {
  if (buf[off] === 0x01 && buf[off+1] === 0xC8) {
    log(`  Found 0x01C8 at offset ${off}`)
    const ctx = [...buf.slice(off-4, off+8)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
    log(`  Context: ${ctx}`)
  }
}

// Step 3: Scan after Int_Temp data (12048+) to find next channel metadata
log('\n=== Bytes 12032-12128 (end of Int_Temp data + next channel start) ===')
for (let off = 12032; off < 12144; off += 16) {
  const hex = [...buf.slice(off, off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...buf.slice(off,off+16)].map(b=>(b>=32&&b<127)?String.fromCharCode(b):'.').join('')
  const u16be_10 = buf.readUInt16BE(off+10) // where we expect record count
  const u32le_0 = buf.readUInt32LE(off)
  log(`  ${off}: ${hex}  |${asc}|  u16@10=${u16be_10} u32le@0=${u32le_0}`)
}

// Step 4: If the metadata block is 16 bytes and contains the record count at bytes 10-11,
// then the next channel starts at 12048+16 = 12064 with its own data.
// Try to identify the next channel by its float64 values.
log('\n=== Trying to identify channel 2 (start at 12048): float64 patterns ===')
// The channel metadata might not be 16 bytes. Let me try scanning for the next valid
// block of consistent float64 values.

// Scan from 12048 onwards, looking for a run of consistent float64 values
const SCAN_START = 12048
const SCAN_END = Math.min(SCAN_START + 200000, buf.length - 16)

// For each possible offset 12048 to 12064, try reading float64 at +4 and see if consistent
for (let startOff = 12048; startOff < 12080; startOff++) {
  let runLen = 0
  let prevVal = null
  const stride = 16
  for (let off = startOff; off < SCAN_END; off += stride) {
    const v = buf.readDoubleBE(off + 4)
    if (!isFinite(v) || Math.abs(v) > 1e10) break
    if (prevVal !== null && Math.abs(v - prevVal) > 5000) break // big jump
    if (prevVal !== null && v > 0 && v < 50000) runLen++
    prevVal = v
    if (runLen > 20) {
      log(`  startOff=${startOff}: 20+ valid f64@+4 values starting at ${startOff}, first=${buf.readDoubleBE(startOff+4).toFixed(2)}`)
      const vals = []
      for (let k = 0; k < 5; k++) vals.push(buf.readDoubleBE(startOff + 4 + k*stride).toFixed(2))
      log(`    Values: ${vals.join(', ')}...`)
      break
    }
  }
}

// Also try stride 20 or 12
for (const stride of [12, 20, 24]) {
  let runLen = 0
  let prevVal = null
  const startOff = 12048
  for (let off = startOff; off < SCAN_END; off += stride) {
    const v = buf.readDoubleBE(off)
    if (!isFinite(v) || Math.abs(v) > 1e10) break
    if (prevVal !== null && v > 0 && v < 50000) runLen++
    prevVal = v
    if (runLen > 20) {
      log(`  stride=${stride}, f64@+0: 20+ valid values from ${startOff}, first=${buf.readDoubleBE(startOff).toFixed(2)}`)
      break
    }
  }
}

// Step 5: Scan forward from 12048 for ANY consistent float64 in RPM range (4000-15000)
log('\n=== Finding RPM-range (4000-15000) float64 values starting after 12048 ===')
const rpmHits = []
for (let off = 12048; off < 400000 - 8; off++) {
  const v = buf.readDoubleBE(off)
  if (v > 4000 && v < 15000) {
    rpmHits.push({ off, v })
  }
}
log(`Total RPM-range float64 hits between 12048-400000: ${rpmHits.length}`)
if (rpmHits.length > 0) {
  log(`First 20: ${rpmHits.slice(0,20).map(h=>`@${h.off}:${h.v.toFixed(0)}`).join(', ')}`)
  if (rpmHits.length > 2) {
    const strides = rpmHits.slice(1,30).map((h,i) => h.off - rpmHits[i].off)
    const freq = {}
    strides.forEach(s => freq[s] = (freq[s]||0)+1)
    log(`Stride freq: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
  }
}

// Step 6: Find GPS speed (39.105 km/h) and nearby GPS data
log('\n=== Searching for GPS speed 39.0-40.0 float64 in first 1M bytes ===')
const speedHits = []
for (let off = 0; off < Math.min(1000000, buf.length - 8); off++) {
  const v = buf.readDoubleBE(off)
  if (v > 39.0 && v < 40.0) {
    speedHits.push({ off, v })
  }
}
log(`GPS speed range hits: ${speedHits.length}`)
speedHits.slice(0,20).forEach(h => log(`  @${h.off}: ${h.v.toFixed(4)}`))
if (speedHits.length > 2) {
  const strides = speedHits.slice(1,30).map((h,i) => h.off - speedHits[i].off)
  const freq = {}
  strides.forEach(s => freq[s] = (freq[s]||0)+1)
  log(`Speed stride freq: ${Object.entries(freq).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([s,c])=>`${s}(×${c})`).join(', ')}`)
}

// Step 7: Look at the CHANNEL HEADER near 4736 byte more carefully
log('\n=== Detailed decode of channel metadata at 4736 ===')
const meta = buf.slice(4736, 4752)
const metaHex = [...meta].map(b=>b.toString(16).padStart(2,'0')).join(' ')
log(`Bytes 4736-4751: ${metaHex}`)
log(`  As uint32 BE: ${buf.readUInt32BE(4736)}, ${buf.readUInt32BE(4740)}, ${buf.readUInt32BE(4744)}, ${buf.readUInt32BE(4748)}`)
log(`  As uint32 LE: ${buf.readUInt32LE(4736)}, ${buf.readUInt32LE(4740)}, ${buf.readUInt32LE(4744)}, ${buf.readUInt32LE(4748)}`)
log(`  As uint16 BE: ${buf.readUInt16BE(4736)},${buf.readUInt16BE(4738)},${buf.readUInt16BE(4740)},${buf.readUInt16BE(4742)},${buf.readUInt16BE(4744)},${buf.readUInt16BE(4746)},${buf.readUInt16BE(4748)},${buf.readUInt16BE(4750)}`)
log(`  As float64 BE: ${buf.readDoubleBE(4736).toFixed(4)}, ${buf.readDoubleBE(4740).toFixed(4)}, ${buf.readDoubleBE(4744).toFixed(4)}`)

// Step 8: Check if there's a different channel metadata pattern at 12048
log('\n=== Detailed decode at 12048-12080 ===')
for (let off = 12048; off < 12096; off += 16) {
  const hex = [...buf.slice(off,off+16)].map(b=>b.toString(16).padStart(2,'0')).join(' ')
  log(`  ${off}: ${hex}`)
  log(`    u32be: ${buf.readUInt32BE(off)} ${buf.readUInt32BE(off+4)} ${buf.readUInt32BE(off+8)} ${buf.readUInt32BE(off+12)}`)
  log(`    u32le: ${buf.readUInt32LE(off)} ${buf.readUInt32LE(off+4)} ${buf.readUInt32LE(off+8)} ${buf.readUInt32LE(off+12)}`)
  log(`    u16be: ${buf.readUInt16BE(off)} ${buf.readUInt16BE(off+2)} ${buf.readUInt16BE(off+4)} ${buf.readUInt16BE(off+6)} ${buf.readUInt16BE(off+8)} ${buf.readUInt16BE(off+10)} ${buf.readUInt16BE(off+12)} ${buf.readUInt16BE(off+14)}`)
}

// Step 9: Scan entire file for ALL channel metadata candidates:
// Look for 16-byte blocks where uint16 at offset +10 matches a plausible record count (100-10000)
// AND the next 16 bytes contain a float64 in a recognizable range
log('\n=== Scanning for channel metadata blocks (u16@+10 = 100-10000, next f64 in known range) ===')
const knownRanges = [
  {name:'Int_Temp', lo:20, hi:40},
  {name:'RPM', lo:4000, hi:16000},
  {name:'Temp_1', lo:20, hi:150},
  {name:'Temp_2', lo:50, hi:500},
  {name:'Alt', lo:200, hi:500},
  {name:'GPS_Spd', lo:0, hi:200},
  {name:'Heading', lo:0, hi:360},
  {name:'Voltage', lo:3, hi:5},
]
const metaBlocks = []
for (let off = 4000; off < buf.length - 32; off += 16) {
  const recCount = buf.readUInt16BE(off + 10)
  if (recCount >= 100 && recCount <= 10000) {
    // Check if next 16 bytes contain a plausible float64
    for (let foff = 4; foff <= 8; foff += 4) {
      const fv = buf.readDoubleBE(off + 16 + foff)
      for (const range of knownRanges) {
        if (fv > range.lo && fv < range.hi) {
          metaBlocks.push({off, recCount, foff, fv, channel: range.name})
          break
        }
      }
    }
  }
}
log(`Found ${metaBlocks.length} candidate metadata blocks`)
metaBlocks.slice(0,30).forEach(m => {
  log(`  @${m.off}: recCount=${m.recCount}, first_f64@+${m.foff+16}=${m.fv.toFixed(3)}, likely=${m.channel}`)
})

writeFileSync('C:\\Users\\jacqu\\kart-connect\\scripts\\ocd-analysis11.txt', lines.join('\n'))
log(`\nSaved ${lines.length} lines.`)
