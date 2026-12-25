/**
 * Quarterly update script — fetches all karting venues from OpenStreetMap
 * and writes them to src/data/kartTracks.json for bundling with the app.
 *
 * Run from the project root:
 *   node scripts/update-kart-tracks.mjs
 *   node scripts/update-kart-tracks.mjs --partial   (export cached tiles only, no fetching)
 *
 * Requires Node 18+ (built-in fetch). Falls back to https module on older Node.
 */

import { createRequire } from 'module'
import { writeFileSync, readFileSync, existsSync, unlinkSync } from 'fs'
import { fileURLToPath } from 'url'
import path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(__dirname, '..', 'src', 'data', 'kartTracks.json')
// Successful tiles are cached here so a re-run only fetches what failed.
// Deleted automatically once a full run succeeds.
const CACHE = path.join(__dirname, '.overpass-tile-cache.json')

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

// The planet-wide query is too heavy for public mirrors (504s), so split the
// world into bbox tiles. Each tile is a small, fast request.
const LAT_BANDS = [[-90, -30], [-30, 15], [15, 40], [40, 50], [50, 60], [60, 90]]
const LON_STEP = 30

function tileQuery([s, w, n, e]) {
  return `[out:json][timeout:180][bbox:${s},${w},${n},${e}];
(
  node["sport"="karting"];
  way["sport"="karting"];
  relation["sport"="karting"];
);
out center;`
}

function tiles() {
  const out = []
  for (const [s, n] of LAT_BANDS)
    for (let w = -180; w < 180; w += LON_STEP) out.push([s, w, n, w + LON_STEP])
  return out
}

async function postQuery(url, query) {
  const body = `data=${encodeURIComponent(query)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'KartConnect/1.0 (kartconnect.netlify.app)',
    },
    body,
    signal: AbortSignal.timeout(200_000),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`)
  }
  return res.json()
}

// ── Owner-driver filter ─────────────────────────────────────────────────────
// Kart Connect lists owner-driver (outdoor club/race) circuits only. OSM has no
// tag for owner-driver vs arrive-and-drive, so this is best-effort: it drops
// indoor venues, rental/corporate chains, track sub-sections and fun/kids
// attractions. Outdoor rental tracks tagged like race circuits can slip through.

// Indoor (in several languages)
const INDOOR_RE = /indoor|in-door|\bhalle\b|hallen|kart-?halle|inomhus|innend[øo]rs|indend[øo]rs|overdekt|sis[äa]kart|kryt[áa]|couvert|cubierto|coperto|крыт/i

// Rental / corporate chains and venue types
const RENTAL_RE = new RegExp([
  'team ?sport', 'team ?works?', 'xtreme karting', 'daytona', 'capital karts', 'kartsport',
  'absolutely karting', 'k1 ?speed', 'andretti', 'pole position raceway', 'autobahn indoor',
  'rpm raceway', 'supercharged', 'speedway indoor', 'kartland', 'circuit des enfants',
  'go[- ]?kart(s|ing)? (bar|arena|centre|center|world)', 'family', 'fun ?park', 'funpark', 'kids?\\b', 'kidz',
  'kinder', 'enfants', 'ni[ñn]os', 'bambini', 'mini[- ]?kart', 'pedal', 'tret', 'quad', 'tractor',
  'hover', 'bumper', 'dodgem', 'slot ?car', 'model car', 'r/?c ', '\\bscale\\b', 'mario',
  'laser', 'paintball', 'bowling', 'trampoline', 'golf', 'party', 'corporate', 'street karts',
  'wacky', 'jurassic', '^bumps$', 'off-?road explorers', 'adventure', 'theme park', 'holiday park',
  'electric', 'e-?kart', 'battle ?kart', 'hire', 'rental', 'loc.?kart', 'location', 'verleih', 'alquiler',
  'noleggio', 'drift', 'educaci', 'vial', 'verkehrs', 'automodel', 'modellismo', 'scooter', 'antique',
  'abandon', 'disused', 'cyclone', 'play ?arena', 'amusement', 'luna ?park', 'zoo',
  'escuela', 'conducci', 'driving school', 'fahrschul', 'biathlon', 'traktor', 'truckin', "lil'", 'rookie',
  'minicar', 'crazy', 'awesome', 'atv', 'ラジコン', 'ゴーカート', '실습', '越野', '馆',
].join('|'), 'i')

// Track sub-sections / generic layout names (not venues)
const SECTION_RE = new RegExp([
  '^(turn|sector|curve|corner|bend|kurve|virage|curva|bocht)\\s*\\d+[a-z]?$',
  '\\b(straight|corner|bend|hairpin|chicane|esses|kurve|virage|gerade)$',
  '^(pit|pits|pit ?lane|pit ?exit|pit ?entry|paddock|dummy grid|starting grid|grid|start(/| ?& ?| and )?finish.*)$',
  '^(national|international|club|clubman|outer|inner|short|long|full|north|south|east|west|mill|main|junior|senior|training|practice)( (kart )?(circuit|course|track|loop|layout))$',
  '^(\\d+ ?(m|metre|meter) .*)$',
  '^(go[- ]?(kart|cart)s?|kart(ing)?|go[- ]?(kart|cart)(ing)? track|kart(ing)? track|karting track|kartbahn|kartodromo|kartódromo|piste de karting|pista de karting|pista kart|race ?track|track|circuit|f1 cars|zulu|priory|ashby|bridge|the willows|flamingo \\d+|sector \\d+)$',
].join('|'), 'i')

// Generic karting words (several languages). A name made only of these
// ("Karting", "Pista di Kart", "Картодром", "卡丁车场") isn't a usable venue.
const GENERIC = new Set(['kart', 'karts', 'karting', 'kartings', 'circuit', 'raceway', 'speedway', 'track',
  'racetrack', 'club', 'racing', 'race', 'centre', 'center', 'park', 'international', 'motorsport',
  'motorsports', 'the', 'and', 'des', 'del', 'della', 'pista', 'piste', 'pisti', 'kartodromo', 'kartódromo',
  'kartodromas', 'kartbahn', 'circuito', 'autodrome', 'autodromo', 'ring', 'arena', 'sport', 'sports',
  'association', 'grand', 'prix', 'gokart', 'gokarts', 'gocart', 'cart', 'carts', 'pálya', 'gokartpálya',
  'kardirada', 'motokáry', 'картинг', 'картодром', 'трасса', '卡丁车场', '卡丁车', '赛道', 'پیست', 'کارتینگ',
  'カート', 'サーキット'])
const words = (n) => new Set(n.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !GENERIC.has(w)))

function isOwnerDriverCandidate(tags) {
  const name = tags.name.trim()
  // purely generic name (allow 2-letter initials like "PF International")
  if (!name.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => w.length >= 2 && !GENERIC.has(w))) return false
  if (tags.indoor === 'yes' || tags.indoor === 'room' || tags.indoor === 'area') return false
  if (tags.building || tags['building:part'] || tags.covered === 'yes') return false
  if (tags.brand) return false // chains are rental operations
  if (INDOOR_RE.test(name) || INDOOR_RE.test(tags.description ?? '')) return false
  if (RENTAL_RE.test(name) || RENTAL_RE.test(tags.operator ?? '')) return false
  if (SECTION_RE.test(name)) return false
  if (tags.access === 'no') return false
  return true
}

// Rough distance in km — used to collapse a venue node and its raceway ways
function distKm(a, b) {
  const dLat = (a.lat - b.lat) * 111
  const dLon = (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(dLat, dLon)
}

function extractTracks(elements) {
  const candidates = []
  for (const el of elements) {
    const tags = el.tags ?? {}
    if (!tags.name || !isOwnerDriverCandidate(tags)) continue

    let lat, lon
    if (el.type === 'node') {
      lat = el.lat
      lon = el.lon
    } else if (el.center) {
      lat = el.center.lat
      lon = el.center.lon
    }
    if (lat == null || lon == null) continue

    // Build a short country/region label for disambiguation
    const cc = (tags['addr:country'] ?? '').toUpperCase()
    const city = tags['addr:city'] ?? tags['addr:town'] ?? ''

    candidates.push({
      // Prefer venue-level objects over individual raceway ways when deduping
      rank: tags.highway === 'raceway' ? 1 : 0,
      t: {
        n: tags.name.trim(),
        lat: +lat.toFixed(5),
        lon: +lon.toFixed(5),
        ...(cc ? { cc } : {}),
        ...(city ? { city } : {}),
      },
    })
  }

  // Collapse entries within 1.5 km that share a distinctive name word — the same
  // venue mapped as a node, an area and raceway ways ("Buckmore Park" /
  // "Buckmore Park Kart Circuit"). Different neighbouring venues (PF International
  // vs Fulbeck, Llandow vs South Wales Karting Centre) are kept separate.
  // Keep the venue-level / longest name.
  const sameVenue = (a, b) => {
    if (a.n.toLowerCase() === b.n.toLowerCase()) return true
    const wb = words(b.n)
    for (const w of words(a.n)) if (wb.has(w)) return true
    return false
  }
  candidates.sort((a, b) => a.rank - b.rank || b.t.n.length - a.t.n.length)
  const tracks = []
  const CELL = 0.05 // ~5 km grid for quick neighbour lookup
  const grid = new Map()
  const cellKey = (la, lo) => `${Math.floor(la / CELL)},${Math.floor(lo / CELL)}`
  for (const { t } of candidates) {
    const ci = Math.floor(t.lat / CELL), cj = Math.floor(t.lon / CELL)
    let dup = false
    for (let di = -1; di <= 1 && !dup; di++)
      for (let dj = -1; dj <= 1 && !dup; dj++)
        for (const o of grid.get(`${ci + di},${cj + dj}`) ?? []) if (distKm(t, o) < 1.5 && sameVenue(t, o)) { dup = true; break }
    if (dup) continue
    tracks.push(t)
    const k = cellKey(t.lat, t.lon)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(t)
  }
  return tracks
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchTile(bbox, startMirror) {
  for (let attempt = 0; attempt < OVERPASS_MIRRORS.length; attempt++) {
    const mirror = OVERPASS_MIRRORS[(startMirror + attempt) % OVERPASS_MIRRORS.length]
    try {
      return { data: await postQuery(mirror, tileQuery(bbox)), mirror }
    } catch (e) {
      console.warn(`    ${new URL(mirror).host}: ${e.message.split('\n')[0]}`)
      await sleep(3000)
    }
  }
  return null
}

const MAX_SPLIT_DEPTH = 2

function splitBbox([s, w, n, e]) {
  const ms = (s + n) / 2, mw = (w + e) / 2
  return [[s, w, ms, mw], [s, mw, ms, e], [ms, w, n, mw], [ms, mw, n, e]]
}

async function main() {
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {}
  const saveCache = () => writeFileSync(CACHE, JSON.stringify(cache))

  // --partial: export whatever is cached right now, without fetching and
  // without deleting the cache, so a later full run carries on from here.
  if (process.argv.includes('--partial')) {
    const seen = new Map()
    for (const els of Object.values(cache)) for (const el of els) seen.set(`${el.type}/${el.id}`, el)
    const tracks = extractTracks([...seen.values()])
    writeFileSync(OUT, JSON.stringify(tracks, null, 0))
    console.log(`PARTIAL export: ${seen.size} unique elements, ${tracks.length} named tracks -> ${OUT}`)
    console.log('Cache kept — run without --partial to fetch the remaining tiles.')
    return
  }

  if (Object.keys(cache).length) console.log(`Resuming: ${Object.keys(cache).length} tile(s) already cached\n`)

  const failed = []
  let mirrorIdx = 0

  async function run(bbox, label, depth) {
    const key = bbox.join(',')
    if (cache[key]) return
    process.stdout.write(`${'  '.repeat(depth)}${label} [${key}] ... `)
    const res = await fetchTile(bbox, mirrorIdx)
    if (res) {
      mirrorIdx = OVERPASS_MIRRORS.indexOf(res.mirror) // stick with a working mirror
      cache[key] = res.data.elements
      saveCache()
      console.log(`${res.data.elements.length} elements (${new URL(res.mirror).host})`)
      await sleep(1000)
      return
    }
    if (depth < MAX_SPLIT_DEPTH) {
      console.log('failed, splitting into 4')
      const parts = splitBbox(bbox)
      for (let j = 0; j < parts.length; j++) await run(parts[j], `${label}.${j + 1}`, depth + 1)
      // If every sub-tile succeeded, the parent counts as done
      if (parts.every((b) => cache[b.join(',')])) {
        cache[key] = parts.flatMap((b) => cache[b.join(',')])
        saveCache()
      }
      return
    }
    console.log('FAILED')
    failed.push(bbox)
  }

  const all = tiles()
  for (let i = 0; i < all.length; i++) await run(all[i], `Tile ${i + 1}/${all.length}`, 0)

  if (failed.length) {
    console.error(`\n${failed.length} tile(s) failed — NOT writing output to avoid a partial dataset.`)
    for (const b of failed) console.error(`  [${b.join(',')}]`)
    console.error('Progress is cached — just re-run the script to fetch only the missing tiles.')
    process.exit(1)
  }

  const seen = new Map()
  for (const b of all) for (const el of cache[b.join(',')]) seen.set(`${el.type}/${el.id}`, el)
  const tracks = extractTracks([...seen.values()])
  console.log(`\n${seen.size} unique elements, extracted ${tracks.length} named tracks`)

  writeFileSync(OUT, JSON.stringify(tracks, null, 0))
  unlinkSync(CACHE)
  console.log(`Written to ${OUT}`)
  console.log('Now run: npm run build && netlify deploy --prod --dir=dist')
}

main()
