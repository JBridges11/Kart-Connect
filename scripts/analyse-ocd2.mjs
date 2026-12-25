import { readFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')

// GPS data confirmed at byte 4404, big-endian doubles, 20-byte stride
// Record = 4 bytes ??? + 8 bytes lat + 8 bytes lon  OR  8+8+4
// Let's figure out the 20-byte record layout

const GPS_START = 4404

console.log('=== GPS record layout (first 10 records, 20-byte stride) ===')
for (let i = 0; i < 10; i++) {
  const off = GPS_START + i * 20
  const b = buf.slice(off, off + 20)
  const lat = buf.readDoubleBE(off)
  const lon = buf.readDoubleBE(off + 8)
  // What are the remaining 4 bytes?
  const extra = b.slice(16, 20)
  const extraUint = buf.readUInt32BE(off + 16)
  const extraFloat = buf.readFloatBE(off + 16)
  console.log(`  rec ${i}: lat=${lat.toFixed(6)} lon=${lon.toFixed(6)} | extra[4]: hex=${extra.toString('hex')} uint=${extraUint} float=${extraFloat.toFixed(3)}`)
}

// Check if there's a timestamp in the FIRST 4 bytes of each record instead
console.log('\n=== Try: 4-byte timestamp first, then lat, lon ===')
for (let i = 0; i < 5; i++) {
  const off = GPS_START + i * 20
  const ts = buf.readUInt32BE(off)
  const lat = buf.readDoubleBE(off + 4)
  const lon = buf.readDoubleBE(off + 12)
  console.log(`  rec ${i}: ts=${ts} (${(ts/1000).toFixed(3)}s) lat=${lat.toFixed(6)} lon=${lon.toFixed(6)}`)
}

// Try 20-byte stride with timestamp as little-endian uint32
console.log('\n=== Try: 4-byte LE timestamp first ===')
for (let i = 0; i < 5; i++) {
  const off = GPS_START + i * 20
  const ts = buf.readUInt32LE(off)
  const lat = buf.readDoubleBE(off + 4)
  const lon = buf.readDoubleBE(off + 12)
  console.log(`  rec ${i}: ts=${ts} lat=${lat.toFixed(6)} lon=${lon.toFixed(6)}`)
}

// Now look at what's before byte 4404 - scan for other channel data (RPM ~10000-15000)
console.log('\n=== Scanning for RPM-range values (BE float32, 10000-17000) in bytes 3500-5000 ===')
for (let off = 3500; off < 5000; off++) {
  const v = buf.readFloatBE(off)
  if (v > 10000 && v < 17000 && isFinite(v)) {
    console.log(`  @${off}: RPM candidate float32BE = ${v.toFixed(0)}`)
  }
}

// Look for RPM as float64
console.log('\n=== Scanning for RPM-range values (BE double, 10000-17000) in bytes 3500-8000 ===')
let rpmHits = 0
for (let off = 3500; off < 8000; off++) {
  const v = buf.readDoubleBE(off)
  if (v > 10000 && v < 17000 && isFinite(v)) {
    console.log(`  @${off}: RPM candidate double BE = ${v.toFixed(0)}`)
    if (++rpmHits > 20) { console.log('  ...stopping at 20 hits'); break }
  }
}

// Check bytes 3900-4500 raw hex to see structure before GPS
console.log('\n=== Raw hex bytes 3900-4050 ===')
for (let off = 3900; off < 4050; off += 16) {
  const slice = buf.slice(off, off + 16)
  const hex = [...slice].map(b => b.toString(16).padStart(2,'0')).join(' ')
  const asc = [...slice].map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : '.').join('')
  console.log(`  ${off.toString().padStart(6)}: ${hex}  |${asc}|`)
}

// Find all sections: look for channel block separators (the è é ê ë... bytes = 0xe8-0xf5)
console.log('\n=== Finding channel-block separator sequences (0xe8 0x00 0xe9 0x00...) ===')
let sepCount = 0
for (let off = 0; off < buf.length - 32; off++) {
  if (buf[off] === 0xe8 && buf[off+1] === 0x00 && buf[off+2] === 0xe9 && buf[off+3] === 0x00) {
    console.log(`  Separator at byte ${off}`)
    if (++sepCount > 30) { console.log('  ...stopping'); break }
  }
}
