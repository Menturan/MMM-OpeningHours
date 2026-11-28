const moment = require('moment')
const { parseOpeningHours, normalizeOsmElement, fetchOsmPlace } = require('../osm.js')
const { getOpeningState } = require('../OpeningHoursLogic.js')
const { isAlwaysOpen } = require('../Parsers.js')

const period = (od, ot, cd, ct) => ({ open: { day: od, time: ot }, close: { day: cd, time: ct } })

describe('parseOpeningHours', () => {
  test('weekday range with one time range', () => {
    expect(parseOpeningHours('Mo-Fr 09:00-17:00')).toEqual([1, 2, 3, 4, 5].map(d => period(d, '0900', d, '1700')))
  })

  test('split hours, several rules and off', () => {
    expect(parseOpeningHours('Mo,We 09:00-12:00,13:00-17:00; Sa 10:00-14:00; Su off')).toEqual([
      period(1, '0900', 1, '1200'), period(1, '1300', 1, '1700'),
      period(3, '0900', 3, '1200'), period(3, '1300', 3, '1700'),
      period(6, '1000', 6, '1400')
    ])
  })

  test('no day selector means every day', () => {
    expect(parseOpeningHours('10:00-20:00')).toHaveLength(7)
  })

  test('closing after midnight ends on the next day, also across the week boundary', () => {
    expect(parseOpeningHours('Fr-Sa 18:00-02:00')).toEqual([period(5, '1800', 6, '0200'), period(6, '1800', 0, '0200')])
    expect(parseOpeningHours('Fr 18:00-26:00')).toEqual([period(5, '1800', 6, '0200')])
  })

  test('a later rule replaces an earlier one for the same day', () => {
    expect(parseOpeningHours('Mo-We 09:00-17:00; Tu off; We 10:00-12:00')).toEqual([
      period(1, '0900', 1, '1700'), period(3, '1000', 3, '1200')
    ])
  })

  test('day ranges wrap around the week', () => {
    expect(parseOpeningHours('Sa-Mo 10:00-12:00').map(p => p.open.day)).toEqual([0, 1, 6])
  })

  test('comma between a time and a day starts a new rule', () => {
    expect(parseOpeningHours('Mo 09:00-17:00, Sa 10:00-14:00')).toEqual([period(1, '0900', 1, '1700'), period(6, '1000', 6, '1400')])
  })

  test('24/7 uses the always-open encoding', () => {
    expect(isAlwaysOpen({ opening_hours: { periods: parseOpeningHours('24/7') } })).toBe(true)
    expect(isAlwaysOpen({ opening_hours: { periods: parseOpeningHours('Mo-Su 00:00-24:00') } })).toBe(true)
  })

  test('a whole day is 00:00 to 00:00 the next day', () => {
    expect(parseOpeningHours('Sa')).toEqual([period(6, '0000', 0, '0000')])
  })

  test('holiday rules are skipped, also when they would otherwise fail (upstream issue 32)', () => {
    const weekdays = [1, 2, 3, 4, 5].map(d => period(d, '0900', d, '1700'))
    expect(parseOpeningHours('Mo-Fr 09:00-17:00; PH off; SH Tu-Th 10:00-12:00')).toEqual(weekdays)
    expect(parseOpeningHours('Mo-Fr,PH 09:00-17:00 "by appointment"')).toEqual(weekdays)
  })

  test('never open gives no periods', () => {
    expect(parseOpeningHours('off')).toEqual([])
  })

  test.each(['', 'Mo-Fr 09:00+', 'Jan-Mar Mo-Fr 09:00-17:00', 'Mo-Fr sunrise-sunset', 'week 1-10 Mo 09:00-17:00', 'Mo 25:00-26:00', 'gibberish'])(
    'throws on unsupported value %p', value => {
      expect(() => parseOpeningHours(value)).toThrow('Unsupported opening_hours')
    })

  test('works with the opening hours logic', () => {
    const periods = parseOpeningHours('Mo-Fr 09:00-12:00,13:00-17:00')
    // 2019-06-04 is a Tuesday.
    const lunch = getOpeningState(periods, moment('2019-06-04T12:30'))
    expect(lunch.isOpen).toBe(false)
    expect(lunch.openingTime.format('ddd HH:mm')).toBe('Tue 13:00')
    const friday = getOpeningState(periods, moment('2019-06-07T18:00'))
    expect(friday.openingTime.format('ddd HH:mm')).toBe('Mon 09:00')
  })
})

describe('OpenStreetMap places', () => {
  const response = (body, ok = true, status = 200) => ({ ok, status, statusText: 'Not Found', json: async () => body })

  test('normalizes name and hours', () => {
    const place = normalizeOsmElement('node/1', { tags: { name: 'Bakery', opening_hours: 'Sa 10:00-14:00' } })
    expect(place).toEqual({
      place_id: 'osm:node/1',
      name: 'Bakery',
      utc_offset_minutes: undefined,
      opening_hours: { periods: [period(6, '1000', 6, '1400')] }
    })
  })

  test('unsupported or missing hours give a place without hours', () => {
    const log = jest.fn()
    expect(normalizeOsmElement('way/2', { tags: { opening_hours: 'Mo sunrise-sunset' } }, log)).toMatchObject({ name: 'way/2', opening_hours: undefined })
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Unsupported opening_hours'))
    expect(normalizeOsmElement('way/2', {}).opening_hours).toBeUndefined()
  })

  test('fetches the element from the OSM API', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(response({ elements: [{ type: 'node', id: 1, tags: { name: 'Bakery', opening_hours: '24/7' } }] }))
    const place = await fetchOsmPlace('node/1', undefined, fetchImpl)
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.openstreetmap.org/api/0.6/node/1.json')
    expect(fetchImpl.mock.calls[0][1].headers['User-Agent']).toContain('MMM-OpeningHours')
    expect(place.name).toBe('Bakery')
  })

  test('rejects bad ids and failed requests', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(response({}, false, 404))
    await expect(fetchOsmPlace('123', undefined, fetchImpl)).rejects.toThrow('Invalid OpenStreetMap id')
    expect(fetchImpl).not.toHaveBeenCalled()
    await expect(fetchOsmPlace('node/9', undefined, fetchImpl)).rejects.toThrow('OpenStreetMap 404')
    fetchImpl.mockResolvedValue(response({ elements: [] }))
    await expect(fetchOsmPlace('node/9', undefined, fetchImpl)).rejects.toThrow('no data')
  })
})
