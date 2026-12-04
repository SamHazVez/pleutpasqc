import palette from './palette.json'
import {
  cleanName,
  QUEBEC_BOUNDS,
  HOUR_MS,
  inQuebecBounds,
  INTENSITY_MIN,
  type ConditionSpan,
  type MfForecast,
  type Place,
  type PointForecast,
  type ProbaSpan,
  type Slot,
} from './meteo'

interface OpenMeteoPayload {
  timezone?: string
  minutely_15: {
    time: number[]
    precipitation: (number | null)[]
    temperature_2m?: (number | null)[]
    apparent_temperature?: (number | null)[]
    wind_speed_10m?: (number | null)[]
    wind_direction_10m?: (number | null)[]
    wind_gusts_10m?: (number | null)[]
  }
  hourly: { time: number[]; precipitation_probability: (number | null)[] }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? v as Record<string, unknown> : {}
const frString = (v: unknown): string => {
  const fr = asRecord(v).fr
  return typeof fr === 'string' ? fr : ''
}

export interface FutureFrame {
  time: number
  url: string
  bounds: [[number, number], [number, number]]
}

export interface FutureRain {
  radarRun: string | null
  past: FutureFrame[]
  frames: FutureFrame[]
}

export interface GeoResult {
  name: string
  lat: number
  lon: number
  area: string
  kind: 'town' | 'address'
}

export interface GeoNear {
  lat: number
  lon: number
}

function fromOpenMeteo(p: OpenMeteoPayload, nowMs: number): PointForecast {
  const m = p.minutely_15
  const rain: Slot[] = []
  const conditions: ConditionSpan[] = []
  for (let i = 0; i < m.time.length; i++) {
    const start = m.time[i] * 1000
    const end = start + INTENSITY_MIN * 60000
    const mm = m.precipitation[i]
    if (mm === null || mm === undefined) break
    if (end <= nowMs) continue
    rain.push({ start, end, mm })
    const tempC = m.temperature_2m?.[i]
    const feelsC = m.apparent_temperature?.[i]
    const windKmh = m.wind_speed_10m?.[i]
    const gustKmh = m.wind_gusts_10m?.[i]
    if (tempC != null && feelsC != null && windKmh != null && gustKmh != null) {
      conditions.push({ start, end, tempC, feelsC, windKmh, gustKmh, windFrom: m.wind_direction_10m?.[i] ?? null })
    }
  }
  const proba: ProbaSpan[] = []
  const h = p.hourly
  for (let i = 0; i < h.time.length; i++) {
    const start = h.time[i] * 1000
    const pct = h.precipitation_probability[i]
    if (start + HOUR_MS <= nowMs || pct === null || pct === undefined) continue
    proba.push({ start, end: start + HOUR_MS, pct })
  }
  return { source: 'open-meteo', timezone: p.timezone ?? null, rain, conditions, proba }
}

export async function fetchWeather(places: Place[], nowMs: number): Promise<PointForecast[]> {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + places.map((p) => p.lat).join(',') + '&longitude=' + places.map((p) => p.lon).join(',')
    + '&minutely_15=precipitation,temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m'
    + '&hourly=precipitation_probability'
    + '&forecast_days=2&timezone=auto&timeformat=unixtime'
  const res = await earlyFetch(url)
  if (!res.ok) throw new Error('open-meteo http ' + res.status)
  const data = await res.json()
  // Open-Meteo renvoie un objet pour un lieu et une liste au-dela
  const list: OpenMeteoPayload[] = Array.isArray(data) ? data : [data]
  if (list.length !== places.length) throw new Error('open-meteo : ' + list.length + ' lieux au lieu de ' + places.length)
  return list.map((p) => fromOpenMeteo(p, nowMs))
}

declare global {
  interface Window { __ppEarly?: Record<string, Promise<Response>> }
}

// contrat avec le script inline d'index.html : memes URL, consommees une fois
function earlyFetch(url: string): Promise<Response> {
  const early = window.__ppEarly
  const p = early?.[url]
  if (p && early) {
    delete early[url]
    return p
  }
  return fetch(url)
}
const timeOf = (v: unknown) => Date.parse(typeof v === 'string' ? v : '')


const ECCC_URL = 'https://api.weather.gc.ca/collections/citypageweather-realtime/items'
const ECCC_SEARCH_DEG = 0.5

function ecccUrl(lat: number, lon: number): string {
  const r = ECCC_SEARCH_DEG
  return ECCC_URL + '?f=json&lang=fr-CA&limit=100&bbox='
    + [lon - r, lat - r, lon + r, lat + r].join(',')
}

function squaredDistance(lat: number, lon: number, otherLat: number, otherLon: number): number {
  const dx = (lon - otherLon) * Math.cos(lat * Math.PI / 180)
  const dy = lat - otherLat
  return dx * dx + dy * dy
}

function alertHour(raw: unknown, nowMs: number): MfForecast['hours'][number] | null {
  const warning = asRecord(raw)
  const text = [frString(warning.eventIssue), frString(warning.description)].join(' ').toLowerCase()
  const folded = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const kind = folded.includes('orage') ? (folded.includes('veille') ? 'Risque d\'orage' : 'Orage')
    : folded.includes('vergla') ? 'Pluie verglaçante'
    : folded.includes('neige') ? 'Neige'
    : folded.includes('brouillard') ? 'Brouillard' : null
  if (!kind) return null
  const expiry = timeOf(frString(warning.expiryTime))
  if (Number.isFinite(expiry) && expiry <= nowMs) return null
  return {
    start: nowMs,
    end: Number.isFinite(expiry) ? expiry : nowMs + 2 * HOUR_MS,
    snowCm: kind === 'Neige' ? 1 : 0,
    desc: kind,
  }
}

export async function fetchForecastECCC(place: Place, nowMs: number): Promise<MfForecast | null> {
  const res = await earlyFetch(ecccUrl(place.lat, place.lon))
  if (!res.ok) throw new Error('ECCC citypage http ' + res.status)
  const data: unknown = await res.json()
  const features = Array.isArray(asRecord(data).features) ? asRecord(data).features as unknown[] : []
  let nearest: { properties: Record<string, unknown>; distance: number } | null = null
  for (const raw of features) {
    const feature = asRecord(raw)
    const coords = asRecord(feature.geometry).coordinates
    if (!Array.isArray(coords) || !isNum(coords[0]) || !isNum(coords[1])) continue
    const distance = squaredDistance(place.lat, place.lon, coords[1], coords[0])
    if (!nearest || distance < nearest.distance) {
      nearest = { properties: asRecord(feature.properties), distance }
    }
  }
  if (!nearest) return null

  const hourlyGroup = asRecord(nearest.properties.hourlyForecastGroup)
  const rawHours = Array.isArray(hourlyGroup.hourlyForecasts) ? hourlyGroup.hourlyForecasts as unknown[] : []
  const hours = rawHours.flatMap((raw) => {
    const hour = asRecord(raw)
    const start = timeOf(hour.timestamp)
    const desc = frString(hour.condition)
    if (!Number.isFinite(start) || start + HOUR_MS <= nowMs || !desc) return []
    return [{ start, end: start + HOUR_MS, snowCm: /neige/i.test(desc) ? 1 : 0, desc }]
  })
  const warnings = Array.isArray(nearest.properties.warnings) ? nearest.properties.warnings as unknown[] : []
  hours.push(...warnings.map((warning) => alertHour(warning, nowMs)).filter((h): h is MfForecast['hours'][number] => h !== null))

  return {
    dept: null,
    country: 'CA',
    hours,
    hazards: [],
  }
}
const RADAR_BASE: string = import.meta.env.VITE_RADAR_BASE || 'https://raw.githubusercontent.com/SamHazVez/pleutpasqc/radar'

interface FrameManifest {
  run: string
  past: FutureFrame[]
  frames: FutureFrame[]
}

async function fetchManifest(base: string): Promise<FrameManifest | null> {
  const res = await earlyFetch(base + '/manifest.json')
  if (!res.ok) throw new Error('manifest frames http ' + res.status)
  const m = await res.json()
  if (!m.run || !m.bounds || !m.frames?.length) return null
  const toFrame = (f: { time: number; file: string }) => ({ time: f.time, url: base + '/' + f.file, bounds: m.bounds })
  return {
    run: m.run,
    past: (m.past ?? []).map(toFrame),
    frames: m.frames.map(toFrame),
  }
}

export async function fetchFutureRain(): Promise<FutureRain | null> {
  if (!RADAR_BASE) return null
  const radar = await fetchManifest(RADAR_BASE).catch(() => null)
  if (!radar) return null
  return {
    radarRun: radar.run,
    past: radar.past,
    frames: radar.frames,
  }
}

const STEP_COLORS = palette.steps.map((s) => ({
  mm: s.mm,
  rgb: [parseInt(s.hex.slice(1, 3), 16), parseInt(s.hex.slice(3, 5), 16), parseInt(s.hex.slice(5, 7), 16)],
}))

const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))

const frameImages = new Map<string, Promise<HTMLImageElement>>()

// Image + decode (et non createImageBitmap) : le navigateur partage alors l'image decodee
// avec la carte au lieu de la decoder deux fois
export function loadFrameImage(url: string): Promise<HTMLImageElement> {
  let p = frameImages.get(url)
  if (!p) {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    p = img.decode().then(() => img)
    p.catch(() => frameImages.delete(url))
    frameImages.set(url, p)
  }
  return p
}

export function forgetFrameImages(keep: Set<string>): void {
  for (const url of [...frameImages.keys()]) {
    if (!keep.has(url)) frameImages.delete(url)
  }
}

// frames lame d'eau des branches piaf / data : lignes reechantillonnees en Mercator, un pixel
// opaque = une couleur exacte de la palette ; fenetre 3x3 px (~5 km) par point, null hors frame
export async function sampleFramePoints(frame: FutureFrame, points: Place[]): Promise<(number | null)[]> {
  const [[south, west], [north, east]] = frame.bounds
  const img = await loadFrameImage(frame.url)
  const w = img.naturalWidth
  const h = img.naturalHeight
  const px = points.map(({ lat, lon }) => {
    if (lat <= south || lat >= north || lon <= west || lon >= east) return null
    return {
      x: Math.floor(((lon - west) / (east - west)) * w),
      y: Math.floor(((merc(north) - merc(lat)) / (merc(north) - merc(south))) * h),
    }
  })
  const inside = px.filter((q): q is { x: number; y: number } => q !== null)
  if (!inside.length) return px.map(() => null)
  const x0 = Math.max(0, Math.min(...inside.map((q) => q.x)) - 1)
  const y0 = Math.max(0, Math.min(...inside.map((q) => q.y)) - 1)
  const x1 = Math.min(w - 1, Math.max(...inside.map((q) => q.x)) + 1)
  const y1 = Math.min(h - 1, Math.max(...inside.map((q) => q.y)) + 1)
  const cw = x1 - x0 + 1
  const ch = y1 - y0 + 1
  const cv = document.createElement('canvas')
  cv.width = cw
  cv.height = ch
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('canvas 2d indisponible')
  ctx.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch)
  const data = ctx.getImageData(0, 0, cw, ch).data
  return px.map((q) => {
    if (!q) return null
    let max = 0
    for (let y = Math.max(0, q.y - 1); y <= Math.min(h - 1, q.y + 1); y++) {
      for (let x = Math.max(0, q.x - 1); x <= Math.min(w - 1, q.x + 1); x++) {
        const i = ((y - y0) * cw + (x - x0)) * 4
        if (data[i + 3] !== 255) continue
        const step = STEP_COLORS.find((c) => c.rgb[0] === data[i] && c.rgb[1] === data[i + 1] && c.rgb[2] === data[i + 2])
        if (step && step.mm > max) max = step.mm
      }
    }
    return max
  })
}

const PHOTON = 'https://photon.komoot.io'
// un geocodeur lent ne doit pas bloquer la recherche plus de 6 s
const GEO_TIMEOUT_MS = 6000

async function geoFetch(url: string, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(new DOMException('geocodeur trop lent', 'TimeoutError')), GEO_TIMEOUT_MS)
  ctl.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  const onAbort = () => ctl.abort(signal?.reason)
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  try {
    return await fetch(url, { signal: ctl.signal })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

function nearParams(near?: GeoNear): string {
  return near ? '&lat=' + near.lat + '&lon=' + near.lon : ''
}

const PHOTON_BBOX = [QUEBEC_BOUNDS[0][1], QUEBEC_BOUNDS[0][0], QUEBEC_BOUNDS[1][1], QUEBEC_BOUNDS[1][0]].join(',')

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: { name?: string; city?: string; county?: string; country?: string; countrycode?: string }
}

type PhotonResult = GeoResult & { fr: boolean }

async function photonName(lat: number, lon: number, signal?: AbortSignal): Promise<string | null> {
  const res = await geoFetch(PHOTON + '/reverse?lat=' + lat + '&lon=' + lon + '&lang=fr', signal)
  if (!res.ok) throw new Error('photon http ' + res.status)
  const data = await res.json()
  const p = ((data.features || []) as PhotonFeature[])[0]?.properties
  return cleanName(p?.city ?? p?.name) || null
}

export async function reverseGeocodeName(lat: number, lon: number, signal?: AbortSignal): Promise<string | null> {
  return photonName(lat, lon, signal).catch(() => null)
}

async function searchPhoton(q: string, near?: GeoNear, signal?: AbortSignal): Promise<PhotonResult[]> {
  const res = await geoFetch(PHOTON + '/api/?q=' + encodeURIComponent(q)
    + '&lang=fr&limit=10&layer=city&bbox=' + PHOTON_BBOX + nearParams(near), signal)
  if (!res.ok) throw new Error('photon http ' + res.status)
  const data = await res.json()
  const seen = new Set<string>()
  const out: PhotonResult[] = []
  for (const f of (data.features || []) as PhotonFeature[]) {
    const fr = f.properties.countrycode === 'CA'
    const name = cleanName(f.properties.name)
    const area = cleanName(fr ? f.properties.county : f.properties.country)
    if (!name || seen.has(name + '|' + area)) continue
    seen.add(name + '|' + area)
    out.push({ name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], area, kind: 'town', fr })
  }
  return out
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export async function searchPlaces(q: string, near?: GeoNear, signal?: AbortSignal): Promise<GeoResult[]> {
  const photon = await searchPhoton(q, near, signal)
  if (signal?.aborted) throw new DOMException('recherche annulee', 'AbortError')
  const inZone = (r: GeoResult) => r.name && inQuebecBounds(r.lat, r.lon)
  const photonList = photon
    .map(({ name, lat, lon, area, kind }) => ({ name, lat, lon, area, kind }))
    .filter(inZone)
  const wanted = fold(q.trim())
  const exact = [...photonList].filter((r) => fold(r.name) === wanted)
  const rest = photonList.filter((r) => !exact.includes(r))
  return [...exact, ...rest].slice(0, 5)
}
