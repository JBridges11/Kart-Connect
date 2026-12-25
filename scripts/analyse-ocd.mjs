import { readFileSync } from 'fs'

const buf = readFileSync('C:\\Users\\jacqu\\kart-connect\\sample-session.ocd')

// The file uses UTF-16 LE for text — strip nulls to read it as ASCII
function readUtf16LE(buf, offset, maxLen) {
  let s = ''
  for (let i = offset; i < offset + maxLen && i + 1 < buf.length; i += 2) {
    const c = buf[i]
    if (c === 0 && buf[i + 1] === 0) break
    if (buf[i + 1] === 0 && c >= 0x20 && c < 0x7f) s += String.fromCharCode(c)
  }
  return s
}

// Find all UTF-16 strings in the header region (first 8KB)
const HEADER_SIZE = 8192
let pos = 0

// Skip the "OCDBinaryFile" signature
const sig = readUtf16LE(buf, 0, 30)
console.log('Signature:', sig)

// Scan entire header region for readable UTF-16 strings
console.log('\n--- All readable strings in first 8KB ---')
let i = 0
while (i < HEADER_SIZE - 1) {
  // Check if this looks like start of a UTF-16 LE string (printable ASCII + null)
  if (buf[i] >= 0x20 && buf[i] < 0x7f && buf[i + 1] === 0) {
    let s = ''
    let j = i
    while (j < HEADER_SIZE - 1 && buf[j] >= 0x20 && buf[j] < 0x7f && buf[j + 1] === 0) {
      s += String.fromCharCode(buf[j])
      j += 2
    }
    if (s.length >= 3) {
      console.log(`  @${i.toString().padStart(6)}: "${s}"`)
      i = j
      continue
    }
  }
  i++
}

// Find where data section starts — look for the transition from header to dense binary
// The data section likely starts after a recognisable marker or after session metadata
console.log('\n--- Scanning for data section boundary ---')
// Look for long runs of non-null bytes (the binary data will have no null pattern)
for (let off = 4000; off < buf.length - 16; off += 16) {
  // Count null bytes in this 16-byte window
  let nulls = 0
  for (let k = 0; k < 16; k++) if (buf[off + k] === 0) nulls++
  if (nulls <= 2) {
    console.log(`Data section likely starts around byte ${off}`)
    // Show the 16 bytes before as context
    const pre = readUtf16LE(buf, Math.max(0, off - 64), 64)
    console.log('Last text before data:', pre)
    break
  }
}

// Try to decode IEEE 754 doubles from various offsets in the data section
// to find GPS lat/lon (should be ~42.x for Viterbo, Italy)
console.log('\n--- Searching for Viterbo GPS coords (lat ~42.3, lon ~12.1) ---')
for (let off = 3000; off < buf.length - 8; off++) {
  const val = buf.readDoubleBE(off)
  if (val > 42.0 && val < 42.5) {
    const lon = buf.readDoubleBE(off + 8)
    console.log(`  Found lat candidate at byte ${off}: ${val.toFixed(6)}, next 8 bytes as lon: ${lon.toFixed(6)}`)
  }
}

// Also try little-endian doubles for lat
console.log('\n--- Same search little-endian ---')
for (let off = 3000; off < buf.length - 8; off++) {
  const val = buf.readDoubleLE(off)
  if (val > 42.0 && val < 42.5) {
    const lon = buf.readDoubleLE(off + 8)
    console.log(`  Found lat candidate at byte ${off}: ${val.toFixed(6)}, next 8 bytes as lon: ${lon.toFixed(6)}`)
  }
}
