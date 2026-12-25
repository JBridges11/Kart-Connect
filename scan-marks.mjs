import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
const byteLen = buf.length

// The OCD header uses UTF-16 BE for strings.
// We found "marks" at offset ~130. Let's decode the header more systematically.

function readUTF16String(off) {
  let s = ''
  let i = 0
  while (off + i * 2 + 1 < byteLen) {
    const ch = view.getUint16(off + i * 2, false)  // big-endian
    if (ch === 0) break
    s += String.fromCharCode(ch)
    i++
  }
  return { str: s, nextOff: off + (i + 1) * 2 }
}

// Scan the entire header for UTF-16 strings
console.log('=== UTF-16 Strings in first 10000 bytes ===')
let off = 0
while (off < Math.min(byteLen, 10000)) {
  // Look for a null-terminated UTF-16 string by checking if character looks printable
  const ch = view.getUint16(off, false)
  if (ch > 0x20 && ch < 0x7F) {
    const { str, nextOff } = readUTF16String(off)
    if (str.length >= 3) {
      console.log(`  off=${off}: "${str}"`)
      off = nextOff
      continue
    }
  }
  off += 2
}

// Specifically look for "marks" and print surrounding bytes
console.log('\n=== Scan for "marks" pattern (6d 61 72 6b 73 in UTF-16) ===')
for (let i = 0; i < Math.min(byteLen, 20000) - 10; i += 2) {
  const c0 = view.getUint16(i, false)
  const c1 = view.getUint16(i+2, false)
  const c2 = view.getUint16(i+4, false)
  const c3 = view.getUint16(i+6, false)
  const c4 = view.getUint16(i+8, false)
  if (c0 === 0x006D && c1 === 0x0061 && c2 === 0x0072 && c3 === 0x006B && c4 === 0x0073) {
    console.log(`  Found "marks" at offset ${i}`)
    // Print 100 bytes before and after
    console.log(`  Bytes ${i-20} to ${i+60}:`)
    const bytes = []
    for (let j = Math.max(0,i-20); j < Math.min(byteLen, i+80); j++) {
      bytes.push(view.getUint8(j).toString(16).padStart(2,'0'))
    }
    console.log('  ' + bytes.join(' '))
    // Try interpreting the bytes after "marks\0" as float64 BE values (GPS coordinates)
    console.log('\n  Float64 BE values starting 2 bytes after "marks\\0":')
    const afterMarks = i + 12  // "marks" = 5 chars + null = 12 bytes in UTF-16
    for (let k = 0; k < 10; k++) {
      const valOff = afterMarks + k * 8
      if (valOff + 8 > byteLen) break
      const v = view.getFloat64(valOff, false)
      console.log(`    [${k}] offset=${valOff}: ${isFinite(v) ? v.toFixed(8) : 'NaN/Inf'} (raw bytes: ${Array.from({length:8},(_,j)=>view.getUint8(valOff+j).toString(16).padStart(2,'0')).join(' ')})`)
    }
    // Also try float64 LE
    console.log('\n  Float64 LE values:')
    for (let k = 0; k < 10; k++) {
      const valOff = afterMarks + k * 8
      if (valOff + 8 > byteLen) break
      const v = view.getFloat64(valOff, true)
      console.log(`    [${k}] offset=${valOff}: ${isFinite(v) ? v.toFixed(8) : 'NaN/Inf'}`)
    }
  }
}

// Also look for float64 values in the 42.0-43.0 range (Viterbo latitude) outside the GPS data block
console.log('\n=== Float64 values 42.0-43.0 (Viterbo latitude) in first 5000 bytes (header region) ===')
for (let f = 0; f < 5000; f += 2) {
  const v = view.getFloat64(f, false)
  if (isFinite(v) && v >= 42.0 && v <= 43.0) {
    const lon = view.getFloat64(f + 8, false)
    console.log(`  off=${f}: lat=${v.toFixed(8)}, next_float64=${isFinite(lon) ? lon.toFixed(8) : 'NaN'} ${(lon > 11 && lon < 13) ? '← looks like Viterbo lon!' : ''}`)
  }
  // Also try LE
  const vLE = view.getFloat64(f, true)
  if (isFinite(vLE) && vLE >= 42.0 && vLE <= 43.0) {
    const lon = view.getFloat64(f + 8, true)
    console.log(`  off=${f} (LE): lat=${vLE.toFixed(8)}, next_float64_LE=${isFinite(lon) ? lon.toFixed(8) : 'NaN'} ${(lon > 11 && lon < 13) ? '← looks like Viterbo lon!' : ''}`)
  }
}
