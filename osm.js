/*
 * OpenStreetMap support (server side only).
 *
 *   parseOpeningHours  turns an OSM `opening_hours` value into the internal
 *                      periods shape (see placesApi.js).
 *   fetchOsmPlace      reads the name and opening hours of an OSM element.
 *
 * The parser covers the weekly part of the opening_hours syntax, which is what
 * most places use:
 *
 *   24/7
 *   Mo-Fr 09:00-17:00
 *   Mo-Fr 09:00-12:00,13:00-17:00; Sa 10:00-14:00; Su off
 *   Mo,We-Fr 08:00-18:00; Fr-Sa 18:00-02:00
 *   10:00-20:00                      (every day)
 *
 * Rules are separated by `;`. A later rule replaces earlier ones for the days it
 * names. Public and school holiday rules (PH, SH) are skipped, because the
 * module has no holiday calendar. Anything else it does not understand (months,
 * dates, week numbers, sunrise/sunset, open-ended times) throws, and the place
 * is shown without hours rather than with wrong ones.
 */

const OSM_API_URL = 'https://api.openstreetmap.org/api/0.6/'
const FETCH_TIMEOUT_MS = 15000
// The OSM API usage policy asks clients to identify themselves.
const USER_AGENT = 'MMM-OpeningHours (MagicMirror module)'

const DAYS = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 }
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)'
const DAY_SELECTOR = new RegExp('^(' + DAY + '(?:\\s*[-,]\\s*' + DAY + ')*)(?![a-z])\\s*:?\\s*(.*)$', 'i')
const TIME_RANGE = /^(\d{1,2})[:.h](\d{2})\s*-\s*(\d{1,2})[:.h](\d{2})$/
const MINUTES_PER_DAY = 24 * 60

function unsupported (value, part) {
  return new Error('Unsupported opening_hours "' + value + '"' + (part ? ' (at "' + part + '")' : ''))
}

// 'Mo-We,Fr,PH' -> { days: [1, 2, 3, 5], holiday: true }
function parseDays (selector) {
  const days = new Set()
  let holiday = false
  selector.split(',').forEach(part => {
    const [from, to] = part.split('-').map(d => d.trim().toLowerCase())
    if (from === 'ph' || from === 'sh' || to === 'ph' || to === 'sh') {
      holiday = true
      return
    }
    if (to === undefined) {
      days.add(DAYS[from])
      return
    }
    // Ranges may wrap around the week, e.g. Sa-Mo.
    for (let day = DAYS[from]; ; day = (day + 1) % 7) {
      days.add(day)
      if (day === DAYS[to]) break
    }
  })
  return { days: [...days], holiday }
}

// '09:00-12:00,13:00-17:00' -> [[540, 720], [780, 1020]]. A close at or before the open is the next day.
function parseTimes (times, value) {
  return times.split(',').map(part => {
    const match = TIME_RANGE.exec(part.trim())
    if (!match) throw unsupported(value, part.trim())
    const open = Number(match[1]) * 60 + Number(match[2])
    let close = Number(match[3]) * 60 + Number(match[4])
    if (open >= MINUTES_PER_DAY || close > 2 * MINUTES_PER_DAY || Number(match[2]) > 59 || Number(match[4]) > 59) {
      throw unsupported(value, part.trim())
    }
    if (close <= open) close += MINUTES_PER_DAY
    return [open, close]
  })
}

const toTime = minutes => String(Math.floor(minutes / 60)).padStart(2, '0') + String(minutes % 60).padStart(2, '0')

/*
 * Returns the internal periods array. An empty array means "never open".
 * Throws on a value it does not understand.
 */
function parseOpeningHours (value) {
  if (typeof value !== 'string' || value.trim() === '') throw unsupported(value)
  const cleaned = value
    .replace(/"[^"]*"/g, '') // comments
    .split('||')[0] // fallback rules
    // "Mo-Fr 09:00-17:00, Sa 10:00-14:00": a comma between a time and a day starts a new rule.
    .replace(new RegExp('(\\d|off|closed)\\s*,\\s*(?=' + DAY + '(?![a-z]))', 'gi'), '$1;')

  const week = [[], [], [], [], [], [], []] // per day: [openMinutes, closeMinutes]
  cleaned.split(';').map(rule => rule.trim()).filter(rule => rule !== '').forEach(rule => {
    let days = [0, 1, 2, 3, 4, 5, 6]
    let rest = rule
    const selector = DAY_SELECTOR.exec(rule)
    if (selector) {
      const parsed = parseDays(selector[1])
      // A rule for holidays only. Skipped: the module does not know when holidays are.
      if (parsed.days.length === 0) return
      days = parsed.days
      rest = selector[2].trim()
    }

    let ranges
    if (/^(off|closed)$/i.test(rest)) ranges = []
    else if (rest === '' || /^open$/i.test(rest) || rest === '24/7') ranges = [[0, MINUTES_PER_DAY]]
    else ranges = parseTimes(rest.replace(/\s+open$/i, ''), value)
    days.forEach(day => { week[day] = ranges })
  })

  if (week.every(ranges => ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === MINUTES_PER_DAY)) {
    // Same encoding as Google uses for 24/7 (see isAlwaysOpen in Parsers.js).
    return [{ open: { day: 0, time: '0000' } }]
  }

  const periods = []
  week.forEach((ranges, day) => ranges.forEach(([open, close]) => {
    periods.push({
      open: { day, time: toTime(open) },
      close: { day: (day + Math.floor(close / MINUTES_PER_DAY)) % 7, time: toTime(close % MINUTES_PER_DAY) }
    })
  }))
  return periods
}

// Internal place shape for an OSM element. Unusable hours give a place without hours, not an error.
function normalizeOsmElement (osmId, element, log = () => {}) {
  const tags = (element && element.tags) || {}
  let periods
  if (tags.opening_hours !== undefined) {
    try {
      periods = parseOpeningHours(tags.opening_hours)
    } catch (error) {
      log(error.message)
    }
  }
  return {
    place_id: 'osm:' + osmId,
    name: tags.name || osmId,
    utc_offset_minutes: undefined, // OSM has no time zone data. The mirror's own time zone is used.
    opening_hours: periods === undefined ? undefined : { periods }
  }
}

// osmId is 'node/123', 'way/123' or 'relation/123', as in the element's URL on openstreetmap.org.
async function fetchOsmPlace (osmId, log, fetchImpl = fetch) {
  if (!/^(node|way|relation)\/\d+$/.test(String(osmId))) {
    throw new Error('Invalid OpenStreetMap id "' + osmId + '". Use e.g. "node/123456".')
  }
  const response = await fetchImpl(OSM_API_URL + osmId + '.json', {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }
  })
  if (!response.ok) {
    throw new Error('OpenStreetMap ' + response.status + ' for ' + osmId + ': ' + response.statusText)
  }
  const body = await response.json()
  const element = body && Array.isArray(body.elements) ? body.elements[0] : undefined
  if (!element) throw new Error('OpenStreetMap returned no data for ' + osmId)
  return normalizeOsmElement(osmId, element, log)
}

module.exports = { parseOpeningHours, normalizeOsmElement, fetchOsmPlace }
