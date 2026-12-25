import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)

// Investigate the "candidates" at offset 202 – are they actually lap times?
// Print raw bytes and the pattern to understand what's really stored there.
console.log('=== Bytes at offset 198-250 ===')
const hexBytes = []
for (let i = 198; i < 260; i++) {
  hexBytes.push(view.getUint8(i).toString(16).padStart(2, '0'))
}
console.log(hexBytes.join(' '))

// Print as uint32 LE every 4 bytes from 200
console.log('\n=== uint32 LE values at offset 200 ===')
for (let off = 200; off < 260; off += 4) {
  const v = view.getUint32(off, true)
  console.log(`  off=${off}: ${v} (0x${v.toString(16).padStart(8,'0')}) = ${(v/1000).toFixed(3)}s if ms`)
}

// What's the increment between consecutive values?
const v0 = view.getUint32(202, true)
const v1 = view.getUint32(206, true)
console.log(`\nDifference between consecutive values: ${v1-v0} (0x${(v1-v0).toString(16)})`)
// 256 = 0x100

// These are NOT lap times - they're just a monotonic sequence incrementing by 256
// Let's see how long this sequence goes and what it could represent
console.log('\n=== What are these? Check bytes 0-512 as hex ===')
const firstBlock = []
for (let i = 0; i < 512; i += 16) {
  const line = []
  for (let j = 0; j < 16 && i+j < 512; j++) {
    line.push(view.getUint8(i+j).toString(16).padStart(2,'0'))
  }
  firstBlock.push(`${i.toString().padStart(4)}: ${line.join(' ')}`)
}
console.log(firstBlock.join('\n'))

// Check if offset 3846 which had 65535 (0xFFFF) is a lap count or delimiter
console.log('\n=== Bytes around offset 3840-3870 ===')
const bytes2 = []
for (let i = 3838; i < 3878; i++) {
  bytes2.push(view.getUint8(i).toString(16).padStart(2,'0'))
}
console.log(bytes2.join(' '))
console.log('uint32 LE values:')
for (let off = 3838; off < 3876; off += 4) {
  const v = view.getUint32(off, true)
  console.log(`  off=${off}: ${v} (0x${v.toString(16)})`)
}
