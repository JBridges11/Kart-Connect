// AiM / MyChron XRK binary parser
// Format reverse-engineered by binary analysis of MyChron GPS data files.
//
// XRK structure: tagged sections identified by ASCII headers.
//
// <hGPS> blocks (12-byte header + 56-byte payload) contain GPS fixes:
//   Header: 3C 68 47 50 53 00 38 00 00 00 01 3E
//   Payload:  +4  ITOW (ms, LE int32)
//             +16 ECEF X (cm, LE int32)
//             +20 ECEF Y (cm, LE int32)
//             +24 ECEF Z (cm, LE int32)
//
// <GPS> sections (8-byte header) contain channel update records:
//   Header: 3C 47 50 53 00 XX XX 3E  (<GPS\0 ??   >)
//   Records: (S [4B addr LE] [2B chId LE] [N bytes data] )
//     dtype=1 → 2 bytes → IEEE 754 float16 (sensors: temps, logger temp)
//     dtype=2 → 2 bytes → uint16 LE        (RPM, wheel speed, etc.)
//     dtype=4 → 4 bytes → int32 LE         (G-force, position)
//
// <hCHS> headers (12-byte header + 112-byte payload) define each channel:
//   d+0  channel ID (LE int32)
//   d+16 dtype       (LE int32)
//   d+24 short name  (8 ASCII bytes, null-padded)
//   d+96 offset      (LE float32)
//   d+100 scale      (LE float32)
//
// XRZ is the same content zlib-compressed (skip 2-byte magic, raw deflate).

import {
  type ParseResult,
  type GpsPoint,
  type ImportedGPSSession,
  detectLapsFromGps,
  computeGForces,
} from './dataLoggerImport'

// ── WGS84 constants ───────────────────────────────────────────────────────────
const WGS84_A   = 6378137.0
const WGS84_F   = 1 / 298.257223563
const WGS84_B   = WGS84_A * (1 - WGS84_F)
const WGS84_E2  = 2 * WGS84_F - WGS84_F * WGS84_F
const WGS84_EP2 = (WGS84_A * WGS84_A - WGS84_B * WGS84_B) / (WGS84_B * WGS84_B)

function ecefToGeodetic(xM: number, yM: number, zM: number): { lat: number; lon: number } {
  const p     = Math.sqrt(xM * xM + yM * yM)
  const theta = Math.atan2(zM * WGS84_A, p * WGS84_B)
  const sinT  = Math.sin(theta)
  const cosT  = Math.cos(theta)
  const lat   = Math.atan2(
    zM + WGS84_EP2 * WGS84_B * sinT * sinT * sinT,
    p  - WGS84_E2  * WGS84_A * cosT * cosT * cosT,
  )
  return { lat: lat * 180 / Math.PI, lon: Math.atan2(yM, xM) * 180 / Math.PI }
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R  = 6371000
  const φ1 = lat1 * Math.PI / 180
  const φ2 = lat2 * Math.PI / 180
  const dφ = (lat2 - lat1) * Math.PI / 180
  const dλ = (lon2 - lon1) * Math.PI / 180
  const a  = Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function driverFromFilename(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '')
  return (base.split('_')[0] || base).trim() || filename
}

// IEEE 754 half-precision (float16) → float64
function float16(h: number): number {
  const sign = (h >> 15) & 1
  const exp  = (h >> 10) & 0x1F
  const mant = h & 0x3FF
  if (exp === 0x1F) return sign ? -Infinity : (mant ? NaN : Infinity)
  if (exp === 0)    return (sign ? -1 : 1) * mant * (2 ** -24)
  return (sign ? -1 : 1) * (1 + mant / 1024) * (2 ** (exp - 15))
}

// ── Channel metadata ──────────────────────────────────────────────────────────
interface ChannelMeta { dtype: number; scale: number; offset: number }

const HCHS_HDR = new Uint8Array([0x3C,0x68,0x43,0x48,0x53,0x00,0x70,0x00,0x00,0x00,0x01,0x3E])

function buildChannelMap(bytes: Uint8Array, view: DataView): Map<number, ChannelMeta> {
  const map = new Map<number, ChannelMeta>()
  const lim = bytes.length - 124
  for (let i = 0; i <= lim; i++) {
    if (bytes[i] !== 0x3C) continue
    let ok = true
    for (let j = 1; j < 12; j++) if (bytes[i + j] !== HCHS_HDR[j]) { ok = false; break }
    if (!ok) continue
    const d  = i + 12
    const id = view.getInt32(d, true)
    if (id <= 0 || id > 200 || map.has(id)) continue
    map.set(id, {
      dtype:  view.getInt32(d + 16, true),
      scale:  view.getFloat32(d + 100, true),
      offset: view.getFloat32(d + 96, true),
    })
  }
  return map
}

// ── Combined GPS-section + hGPS-block scan ────────────────────────────────────
interface RawBlock {
  itowMs: number; x: number; y: number; z: number
  rpm:         number | null
  waterTempC:  number | null
  exhaustTempC: number | null
}

const HGPS_HDR = new Uint8Array([0x3C,0x68,0x47,0x50,0x53,0x00,0x38,0x00,0x00,0x00,0x01,0x3E])

function scanFile(bytes: Uint8Array, view: DataView, chMap: Map<number, ChannelMeta>): RawBlock[] {
  const out: RawBlock[] = []

  // Last-known channel values
  let curRpm:      number | null = null
  let curWater:    number | null = null
  let curExhaust:  number | null = null

  const len = bytes.length
  let i = 0

  while (i < len - 8) {
    if (bytes[i] !== 0x3C) { i++; continue }

    // ── <GPS\0 XX XX 3E> section (channel records) ──────────────────────────
    if (
      bytes[i + 1] === 0x47 && bytes[i + 2] === 0x50 &&
      bytes[i + 3] === 0x53 && bytes[i + 4] === 0x00 && bytes[i + 7] === 0x3E
    ) {
      let pos = i + 8   // first byte after header
      while (pos + 8 < len) {
        if (bytes[pos] !== 0x28 || bytes[pos + 1] !== 0x53) break  // end of records
        const chId = view.getUint16(pos + 6, true)
        const ch   = chMap.get(chId)
        let dBytes = ch ? (ch.dtype === 4 ? 4 : 2) : 2
        const dataStart = pos + 8
        if (dataStart + dBytes >= len) break
        // Verify ) terminator; if mismatch try the other size
        if (bytes[dataStart + dBytes] !== 0x29) {
          const alt = dBytes === 2 ? 4 : 2
          if (dataStart + alt < len && bytes[dataStart + alt] === 0x29) {
            dBytes = alt
          } else {
            pos++; continue    // can't parse this record safely, skip one byte
          }
        }

        if (ch) {
          const rawU16 = dBytes === 2 ? view.getUint16(dataStart, true) : 0
          const rawI32 = dBytes === 4 ? view.getInt32(dataStart, true)  : 0
          const raw    = dBytes === 4 ? rawI32 : rawU16
          const val    = ch.dtype === 1
            ? float16(rawU16) * ch.scale + ch.offset
            : raw * ch.scale + ch.offset

          if (isFinite(val)) {
            if      (chId === 34)              curRpm     = val   // RPM
            else if (chId === 20 || chId === 21) curWater  = val   // TR1/TR2 = coolant
            else if (chId === 18 || chId === 19) curExhaust = val  // TC1/TC2 = EGT
          }
        }
        pos += 9 + dBytes   // 2(S) + 4(addr) + 2(chId) + dBytes + 1())
      }
      i = pos   // resume main loop from end of records
      continue
    }

    // ── <hGPS\0 38 00 00 00 01 3E> block (GPS fix) ───────────────────────────
    if (bytes[i + 1] === 0x68 && i + 68 <= len) {
      let ok = true
      for (let j = 1; j < 12; j++) if (bytes[i + j] !== HGPS_HDR[j]) { ok = false; break }
      if (ok) {
        const d = i + 12
        const x = view.getInt32(d + 16, true)
        const y = view.getInt32(d + 20, true)
        const z = view.getInt32(d + 24, true)
        if (!(x === 0 && y === 0 && z === 0)) {
          out.push({
            itowMs: view.getInt32(d + 4, true),
            x, y, z,
            rpm: curRpm, waterTempC: curWater, exhaustTempC: curExhaust,
          })
        }
        i += 68
        continue
      }
    }

    i++
  }
  return out
}

// ── Session splitting ─────────────────────────────────────────────────────────
function splitSessions(blocks: RawBlock[]): RawBlock[][] {
  if (blocks.length === 0) return []
  const sessions: RawBlock[][] = []
  let cur: RawBlock[] = [blocks[0]]
  for (let i = 1; i < blocks.length; i++) {
    if (Math.abs(blocks[i].itowMs - cur[cur.length - 1].itowMs) > 10_000) {
      if (cur.length >= 25) sessions.push(cur)
      cur = []
    }
    cur.push(blocks[i])
  }
  if (cur.length >= 25) sessions.push(cur)
  return sessions
}

// ── GPS points with channel data ──────────────────────────────────────────────
function toGpsPoints(blocks: RawBlock[]): GpsPoint[] {
  if (blocks.length === 0) return []
  const t0 = blocks[0].itowMs
  let dist = 0, prevLat = 0, prevLon = 0
  const pts: GpsPoint[] = []

  for (let i = 0; i < blocks.length; i++) {
    const { itowMs, x, y, z, rpm, waterTempC, exhaustTempC } = blocks[i]
    const { lat, lon } = ecefToGeodetic(x / 100, y / 100, z / 100)
    if (!isFinite(lat) || !isFinite(lon)) continue
    if (i > 0) dist += haversineM(prevLat, prevLon, lat, lon)
    prevLat = lat; prevLon = lon
    pts.push({
      timeS: (itowMs - t0) / 1000,
      lat, lon,
      speedKmh: null,
      rpm:          rpm ?? null,
      throttlePct:  null,
      waterTempC:   waterTempC ?? null,
      exhaustTempC: exhaustTempC ?? null,
      brakePressure: null, steeringAngle: null,
      lateralG: null, longitudinalG: null,
      lapNumber: null, distanceM: dist,
    })
  }

  // Derive speed from consecutive GPS position deltas
  for (let i = 1; i < pts.length; i++) {
    const dt = pts[i].timeS - pts[i - 1].timeS
    if (dt > 0 && dt < 2) {
      const dm = haversineM(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)
      pts[i].speedKmh = (dm / dt) * 3.6
    }
  }
  if (pts.length > 0) pts[0].speedKmh = pts.length > 1 ? pts[1].speedKmh : 0

  return pts
}

// ── Public API ────────────────────────────────────────────────────────────────
export function parseXrkBinary(filename: string, buffer: ArrayBuffer): ParseResult {
  try {
    if (buffer.byteLength < 68) {
      return { type: 'error', error: `${filename}: File too small` }
    }
    const bytes = new Uint8Array(buffer)
    const view  = new DataView(buffer)

    const chMap = buildChannelMap(bytes, view)
    const raw   = scanFile(bytes, view, chMap)

    if (raw.length === 0) {
      return { type: 'error', error: `${filename}: No GPS blocks found — ensure this XRK file has GPS recording enabled` }
    }

    const sessions = splitSessions(raw)
    if (sessions.length === 0) {
      return { type: 'error', error: `${filename}: GPS data present but all sessions are too short` }
    }

    // Use the longest continuous GPS run
    const best   = sessions.reduce((a, b) => a.length >= b.length ? a : b)
    const points = toGpsPoints(best)
    if (points.length < 10) {
      return { type: 'error', error: `${filename}: Insufficient GPS points` }
    }

    computeGForces(points)
    const { lapGroups, crossings } = detectLapsFromGps(points)

    const session: ImportedGPSSession = {
      id:              `${filename}-xrk`,
      filename,
      brand:           'aim',
      driverLabel:     driverFromFilename(filename),
      points,
      lapGroups,
      lapCrossingTimesS: crossings,
      totalDistanceM:  points[points.length - 1]?.distanceM ?? 0,
      durationS:       points[points.length - 1]?.timeS     ?? 0,
    }
    return { type: 'gps', session }
  } catch (err) {
    return { type: 'error', error: `${filename}: Parse error — ${(err as Error).message}` }
  }
}

// Decompress an XRZ buffer (zlib header = first 2 bytes, then raw deflate).
export async function decompressXrz(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream API not available in this browser — try a Chromium/Firefox browser')
  }
  const raw    = new Uint8Array(buffer).slice(2)   // skip 0x78 0x?? zlib magic
  const ds     = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  await writer.write(raw)
  await writer.close()
  return new Response(ds.readable).arrayBuffer()
}

export async function parseXrzBinary(filename: string, buffer: ArrayBuffer): Promise<ParseResult> {
  try {
    const dec     = await decompressXrz(buffer)
    const xrkName = filename.replace(/\.xrz$/i, '.xrk')
    return parseXrkBinary(xrkName, dec)
  } catch (err) {
    return { type: 'error', error: `${filename}: Decompression failed — ${(err as Error).message}` }
  }
}
