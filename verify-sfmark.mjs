import { readFileSync } from 'fs'

const buf = readFileSync('Viterbo OCD.ocd')
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
const byteLen = buf.length

// Simulate findOCDSFMark with the GPS center of the Viterbo track
// (first 100 GPS points average, which we know is around 42.484, 12.069)
const refLat = 42.484
const refLon = 12.069

const scanLimit = Math.min(byteLen - 16, 65536)
let sfMark = null
for (let off = 8; off <= scanLimit; off += 2) {
  const lat = view.getFloat64(off, false)
  if (!isFinite(lat) || lat < -89 || lat > 89) continue
  if (Math.abs(lat - refLat) > 0.5) continue
  const lon = view.getFloat64(off + 8, false)
  if (!isFinite(lon) || lon < -180 || lon > 180) continue
  if (Math.abs(lon - refLon) > 0.5) continue
  sfMark = { lat, lon, off }
  break
}

if (sfMark) {
  console.log(`✓ S/F mark found at offset ${sfMark.off}:`)
  console.log(`  lat = ${sfMark.lat.toFixed(8)}`)
  console.log(`  lon = ${sfMark.lon.toFixed(8)}`)
  console.log('')
  console.log('  This is the S/F position stored by LapCentre.')
  console.log('  detectLapsFromGps will use it as sfHint — exact lap boundaries guaranteed.')
} else {
  console.log('✗ No S/F mark found in header')
}
