import { afterEach, describe, expect, it, vi } from 'vitest'
import { vehicles } from '../data/vehicles'
import {
  ANCHOR_TTL_MS,
  AUCTION_DURATION_MS,
  HOUR_MS,
  anchorMoved,
  auctionStatus,
  computeOffsetMs,
  getAuctionTiming,
  getOrCreateAnchor,
  normalizedStart,
  parseAuctionStart,
} from './auctionTime'
import {
  KEY_PREFIX,
  addBid,
  createMemoryStore,
  getAllBids,
  getAnchor,
  setAnchor,
  type KeyValueStore,
} from './storage'

const NOW = Date.UTC(2026, 11, 8, 15, 30)

describe('parseAuctionStart', () => {
  it('reads the timezone-less value as UTC', () => {
    expect(parseAuctionStart('2026-04-05T14:00:00')).toBe(Date.UTC(2026, 3, 5, 14))
  })

  it('throws on an unparseable value', () => {
    expect(() => parseAuctionStart('not a date')).toThrow('Invalid auction_start')
  })
})

describe('timezone independence', () => {
  const systemTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

  afterEach(() => {
    // Node keeps the last TZ it was given even after the variable is deleted,
    // so switch back to the system zone before unstubbing.
    vi.stubEnv('TZ', systemTimeZone)
    vi.unstubAllEnvs()
  })

  it('gives the same starts and offset in every timezone', () => {
    const results = ['UTC', 'America/Vancouver', 'Asia/Kolkata', 'Pacific/Chatham'].map((tz) => {
      vi.stubEnv('TZ', tz)
      return {
        localParse: new Date('2026-04-05T14:00:00').getTime(),
        offset: computeOffsetMs(vehicles, NOW),
        start: normalizedStart(vehicles[0], computeOffsetMs(vehicles, NOW)),
      }
    })
    // Sanity check that the timezone switch took effect: a local-time parse moves.
    expect(new Set(results.map((r) => r.localParse)).size).toBe(4)
    expect(new Set(results.map((r) => r.offset)).size).toBe(1)
    expect(new Set(results.map((r) => r.start)).size).toBe(1)
  })

  it('restores the system timezone afterwards', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(systemTimeZone)
  })
})

describe('computeOffsetMs', () => {
  it('moves the latest start to 24.5h after now', () => {
    const list = [{ auction_start: '2026-04-01T10:00:00' }, { auction_start: '2026-04-06T20:00:00' }]
    const offset = computeOffsetMs(list, NOW)
    expect(normalizedStart(list[1], offset)).toBe(NOW + 24.5 * HOUR_MS)
    expect(normalizedStart(list[0], offset)).toBe(NOW + 24.5 * HOUR_MS - (5 * 24 + 10) * HOUR_MS)
  })

  it('is 0 for an empty list', () => {
    expect(computeOffsetMs([], NOW)).toBe(0)
  })
})

describe('auctionStatus', () => {
  const start = NOW
  it.each([
    [start - 1, 'upcoming'],
    [start, 'live'],
    [start + AUCTION_DURATION_MS - 1, 'live'],
    [start + AUCTION_DURATION_MS, 'ended'],
  ] as const)('at now=%d is %s', (now, expected) => {
    expect(auctionStatus(start, now)).toBe(expected)
  })

  it('runs for exactly 72 hours', () => {
    const minute = 60 * 1000
    expect(auctionStatus(start, start + (71 * 60 + 59) * minute)).toBe('live')
    expect(auctionStatus(start, start + 72 * 60 * minute)).toBe('ended')
  })
})

describe('getAuctionTiming', () => {
  const vehicle = { auction_start: '2026-04-05T14:00:00' }
  const offset = NOW - parseAuctionStart(vehicle.auction_start) // start == NOW

  it('counts down to the start when upcoming', () => {
    expect(getAuctionTiming(vehicle, offset, NOW - 5000)).toEqual({
      status: 'upcoming',
      startsAt: NOW,
      endsAt: NOW + AUCTION_DURATION_MS,
      msRemaining: 5000,
    })
  })

  it('counts down to the end when live', () => {
    const timing = getAuctionTiming(vehicle, offset, NOW + HOUR_MS)
    expect(timing.status).toBe('live')
    expect(timing.msRemaining).toBe(AUCTION_DURATION_MS - HOUR_MS)
    expect(timing.endsAt).toBe(NOW + AUCTION_DURATION_MS)
  })

  it('has nothing remaining when ended', () => {
    const timing = getAuctionTiming(vehicle, offset, NOW + AUCTION_DURATION_MS + 1)
    expect(timing).toMatchObject({ status: 'ended', msRemaining: 0 })
  })
})

describe('real inventory at a fixed now', () => {
  const offset = computeOffsetMs(vehicles, NOW)
  const timings = vehicles.map((v) => getAuctionTiming(v, offset, NOW))

  it('gives all 200 vehicles a valid status and finite times', () => {
    expect(timings).toHaveLength(200)
    for (const t of timings) {
      expect(['upcoming', 'live', 'ended']).toContain(t.status)
      expect(Number.isFinite(t.startsAt)).toBe(true)
      expect(t.endsAt - t.startsAt).toBe(AUCTION_DURATION_MS)
      expect(t.msRemaining).toBeGreaterThanOrEqual(0)
    }
  })

  it('yields a mix of live, upcoming and ended lots', () => {
    const statuses = new Set(timings.map((t) => t.status))
    expect(statuses).toEqual(new Set(['upcoming', 'live', 'ended']))
  })

  it('puts the latest start exactly 24.5h from now', () => {
    expect(Math.max(...timings.map((t) => t.startsAt))).toBe(NOW + 24.5 * HOUR_MS)
  })

  it('has no auction starting or ending within 30 minutes of anchor creation', () => {
    const margin = HOUR_MS / 2
    for (const t of timings) {
      expect(Math.abs(t.startsAt - NOW)).toBeGreaterThanOrEqual(margin)
      expect(Math.abs(t.endsAt - NOW)).toBeGreaterThanOrEqual(margin)
    }
  })
})

describe('getOrCreateAnchor', () => {
  const list = [{ auction_start: '2026-04-06T20:00:00' }]
  const bid = { vehicleId: 'a', amount: 100, placedAt: '2026-12-08T15:30:00.000Z' }

  it('creates and saves an anchor when none is stored', () => {
    const store = createMemoryStore()
    const { anchor, saved } = getOrCreateAnchor(store, list, NOW)
    expect(anchor).toEqual({ offsetMs: computeOffsetMs(list, NOW), createdAt: NOW })
    expect(saved).toBe(true)
    expect(getAnchor(store)).toEqual(anchor)
  })

  it('reuses a stored anchor younger than the TTL and keeps the bids', () => {
    const store = createMemoryStore()
    const first = getOrCreateAnchor(store, list, NOW)
    addBid(bid, store)
    expect(getOrCreateAnchor(store, list, NOW + ANCHOR_TTL_MS - 1)).toEqual(first)
    expect(getAllBids(store)).toEqual([bid])
  })

  it('recomputes once the anchor reaches the TTL and clears the bids', () => {
    const store = createMemoryStore()
    getOrCreateAnchor(store, list, NOW)
    addBid(bid, store)
    const later = NOW + ANCHOR_TTL_MS
    const { anchor, saved } = getOrCreateAnchor(store, list, later)
    expect(anchor).toEqual({ offsetMs: computeOffsetMs(list, later), createdAt: later })
    expect(saved).toBe(true)
    expect(getAnchor(store)).toEqual(anchor)
    expect(getAllBids(store)).toEqual([])
  })

  it('reports cleared only when a renewal removed existing bids', () => {
    const store = createMemoryStore()
    expect(getOrCreateAnchor(store, list, NOW).cleared).toBe(false)
    addBid(bid, store)
    expect(getOrCreateAnchor(store, list, NOW + 1).cleared).toBe(false)
    expect(getOrCreateAnchor(store, list, NOW + ANCHOR_TTL_MS).cleared).toBe(true)
    expect(getAllBids(store)).toEqual([])
    expect(getOrCreateAnchor(store, list, NOW + 2 * ANCHOR_TTL_MS).cleared).toBe(false)
  })

  it('recomputes an anchor created in the future (clock change)', () => {
    const store = createMemoryStore()
    setAnchor({ offsetMs: 123, createdAt: NOW + HOUR_MS }, store)
    expect(getOrCreateAnchor(store, list, NOW).anchor.createdAt).toBe(NOW)
  })

  it('recomputes when the stored anchor is corrupt', () => {
    const store = createMemoryStore()
    store.setItem(`${KEY_PREFIX}anchor`, '{not json')
    expect(getOrCreateAnchor(store, list, NOW).anchor).toEqual({ offsetMs: computeOffsetMs(list, NOW), createdAt: NOW })
  })

  it('reports saved: false when the new anchor cannot be written', () => {
    const full: KeyValueStore = {
      ...createMemoryStore(),
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    const { anchor, saved } = getOrCreateAnchor(full, list, NOW)
    expect(saved).toBe(false)
    expect(anchor.createdAt).toBe(NOW)
  })
})

describe('anchorMoved', () => {
  it('is true only when a stored anchor has a different offset', () => {
    expect(anchorMoved({ offsetMs: 5, createdAt: 1 }, 5)).toBe(false)
    expect(anchorMoved({ offsetMs: 6, createdAt: 1 }, 5)).toBe(true)
    expect(anchorMoved(null, 5)).toBe(false)
  })
})
