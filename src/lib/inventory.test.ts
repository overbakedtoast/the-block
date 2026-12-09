import { describe, expect, it } from 'vitest'
import { vehicles } from '../data/vehicles'
import { computeOffsetMs } from './auctionTime'
import { canBuyNow, minNextBid, validateBid } from './bidding'
import {
  AUCTION_STATUSES,
  DEFAULT_FILTERS,
  buildRows,
  buyerStanding,
  countActiveFilters,
  countHiddenByDefaultStatus,
  deriveAuctionState,
  displayPrice,
  filterVehicles,
  getFacets,
  parseFilters,
  parsePrice,
  serializeFilters,
  sortVehicles,
  type Filters,
  type InventoryRow,
} from './inventory'
import type { BidRecord } from './storage'

const NOW = Date.UTC(2026, 11, 8, 15, 30)
const states = new Map(vehicles.map((v) => [v.id, deriveAuctionState(v, [])]))
const rows = buildRows(vehicles, states, computeOffsetMs(vehicles, NOW), NOW)
const facets = getFacets(vehicles)

// Every status, so each filter is tested over all 200 vehicles rather than the default Live ones.
const withFilters = (patch: Partial<Filters>) => filterVehicles(rows, { ...DEFAULT_FILTERS, status: [], ...patch })
const bid = (vehicleId: string, amount: number): BidRecord => ({ vehicleId, amount, placedAt: '2026-12-08T15:30:00.000Z' })

describe('parseFilters / serializeFilters', () => {
  it('reads page and perPage, omitting the defaults', () => {
    expect(parseFilters(new URLSearchParams('page=2&perPage=48'), facets)).toEqual({ ...DEFAULT_FILTERS, page: 2, perPage: 48 })
    expect(serializeFilters({ ...DEFAULT_FILTERS, page: 2, perPage: 12 }).toString()).toBe('page=2&perPage=12')
    expect(serializeFilters({ ...DEFAULT_FILTERS, page: 1, perPage: 24 }).toString()).toBe('')
  })

  it('drops invalid page and perPage values', () => {
    for (const query of ['page=0', 'page=-2', 'page=abc', 'page=1.5', 'perPage=13', 'perPage=0', 'perPage=x']) {
      expect(parseFilters(new URLSearchParams(query), facets)).toEqual(DEFAULT_FILTERS)
    }
    // An out-of-range page is kept here; the list clamps it to the last page.
    expect(parseFilters(new URLSearchParams('page=99'), facets).page).toBe(99)
  })

  it('does not count page or perPage as active filters', () => {
    expect(countActiveFilters({ ...DEFAULT_FILTERS, page: 4, perPage: 48 })).toBe(0)
  })

  it('omits every default, giving an empty query string', () => {
    expect(serializeFilters(DEFAULT_FILTERS).toString()).toBe('')
    expect(parseFilters(new URLSearchParams(), facets)).toEqual(DEFAULT_FILTERS)
  })

  it('round-trips every filter, with repeated keys for multi-value filters', () => {
    const filters: Filters = {
      q: 'ford f-150',
      body: ['truck', 'SUV'],
      make: ['Ford', 'Ram'],
      title: ['clean'],
      province: ['Ontario', 'British Columbia'],
      status: ['live', 'upcoming'],
      minGrade: 4.5,
      minPrice: 10_000,
      maxPrice: 30_000,
      buyNow: true,
      sort: 'price_desc',
      page: 3,
      perPage: 48,
    }
    const params = serializeFilters(filters)
    expect(params.getAll('body')).toEqual(['truck', 'SUV'])
    expect(parseFilters(new URLSearchParams(params.toString()), facets)).toEqual(filters)
  })

  it('ignores invalid values', () => {
    const params = new URLSearchParams(
      'body=SUV&body=spaceship&body=SUV&title=junk&status=paused&minGrade=9&minPrice=-5&maxPrice=abc&buyNow=yes&sort=random&make=%20',
    )
    expect(parseFilters(params, facets)).toEqual({ ...DEFAULT_FILTERS, body: ['SUV'] })
  })

  it('matches makes and provinces case-insensitively, spelled as the facet is', () => {
    expect(facets.makes).toContain('Ford')
    expect(facets.provinces).toContain('British Columbia')
    const params = new URLSearchParams('make=ford&make=FORD&province=british%20columbia')
    expect(parseFilters(params, facets)).toMatchObject({ make: ['Ford'], province: ['British Columbia'] })
  })

  it('drops makes and provinces the panel does not list', () => {
    expect(parseFilters(new URLSearchParams('make=Nope&province=ON'), facets)).toEqual(DEFAULT_FILTERS)
  })

  it('accepts only the minimum grades the panel offers', () => {
    expect(parseFilters(new URLSearchParams('minGrade=3.5'), facets).minGrade).toBeNull()
    expect(parseFilters(new URLSearchParams('minGrade=4.5'), facets).minGrade).toBe(4.5)
    expect(parseFilters(new URLSearchParams('minGrade=3'), facets).minGrade).toBe(3)
  })

  it('drops a whitespace-only search', () => {
    expect(serializeFilters({ ...DEFAULT_FILTERS, q: '   ' }).has('q')).toBe(false)
  })
})

describe('status in the URL', () => {
  const parse = (query: string) => parseFilters(new URLSearchParams(query), facets).status
  const serialize = (status: Filters['status']) => serializeFilters({ ...DEFAULT_FILTERS, status }).toString()

  it('defaults to Live and leaves it out of the URL', () => {
    expect(DEFAULT_FILTERS.status).toEqual(['live'])
    expect(parse('')).toEqual(['live'])
    expect(serialize(['live'])).toBe('')
  })

  it('writes every status as status=all and reads it back as no status filter', () => {
    expect(serialize([])).toBe('status=all')
    expect(parse('status=all')).toEqual([])
    expect(parse('status=all&status=ended')).toEqual([])
  })

  it('keeps explicit statuses as repeated keys, dropping unknown values', () => {
    expect(serialize(['live', 'ended'])).toBe('status=live&status=ended')
    expect(serialize(['upcoming'])).toBe('status=upcoming')
    expect(parse('status=live&status=ended')).toEqual(['live', 'ended'])
    expect(parse('status=upcoming&status=paused')).toEqual(['upcoming'])
    expect(parse('status=live')).toEqual(['live'])
  })

  it('falls back to Live when every given status is unknown', () => {
    expect(parse('status=paused')).toEqual(['live'])
    expect(parse('status=&status=LIVE')).toEqual(['live'])
  })

  it.each([[['live']], [[]], [['live', 'ended']], [['upcoming']], [['ended', 'upcoming', 'live']]] as const)(
    'round-trips %j',
    (status) => {
      const filters: Filters = { ...DEFAULT_FILTERS, status: [...status] }
      expect(parseFilters(new URLSearchParams(serializeFilters(filters).toString()), facets)).toEqual(filters)
    },
  )
})

describe('parsePrice', () => {
  it.each([
    ['', null],
    ['   ', null],
    ['-5', null],
    ['abc', null],
    ['1e20', null],
    ['0', 0],
    ['15000', 15_000],
  ] as const)('parses %j as %s', (input, expected) => {
    expect(parsePrice(input)).toBe(expected)
  })
})

describe('countActiveFilters', () => {
  it('counts panel selections but not search or sort', () => {
    expect(countActiveFilters({ ...DEFAULT_FILTERS, q: 'ford', sort: 'km' })).toBe(0)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, body: ['SUV', 'truck'], minPrice: 1, buyNow: true })).toBe(4)
  })

  it('counts the status group only when it differs from the default Live', () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, status: [] })).toBe(1)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, status: ['upcoming'] })).toBe(1)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, status: ['live', 'upcoming'] })).toBe(2)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, status: ['live', 'upcoming'], body: ['SUV'] })).toBe(3)
  })
})

describe('deriveAuctionState', () => {
  const vehicle = vehicles.find((v) => v.current_bid !== null)!
  const unbid = vehicles.find((v) => v.current_bid === null)!

  it('matches the vehicle when the buyer has no bids', () => {
    const state = deriveAuctionState(vehicle, [])
    expect(state.current_bid).toBe(vehicle.current_bid)
    expect(state.bid_count).toBe(vehicle.bid_count)
  })

  it("uses the buyer's highest bid when it is above the data's current bid and counts every bid", () => {
    const high = vehicle.current_bid! + 1_000
    const state = deriveAuctionState(vehicle, [bid(vehicle.id, high - 500), bid(vehicle.id, high), bid('other', 999_999)])
    expect(state.current_bid).toBe(high)
    expect(state.bid_count).toBe(vehicle.bid_count + 2)
  })

  it('keeps the higher data bid and gives an unbid vehicle its first current bid', () => {
    expect(deriveAuctionState(vehicle, [bid(vehicle.id, 1)]).current_bid).toBe(vehicle.current_bid)
    expect(deriveAuctionState(unbid, [bid(unbid.id, unbid.starting_bid)])).toMatchObject({
      current_bid: unbid.starting_bid,
      bid_count: 1,
    })
  })
})

describe('deriveAuctionState with Buy Now and legacy records', () => {
  const lot = vehicles.find((v) => v.buy_now_price !== null && v.current_bid !== null)!

  it('treats a buy_now record as a bid at the Buy Now price and marks the vehicle purchased', () => {
    const records: BidRecord[] = [
      bid(lot.id, minNextBid(lot)),
      { ...bid(lot.id, lot.buy_now_price!), kind: 'buy_now' },
    ]
    expect(deriveAuctionState(lot, records)).toMatchObject({
      current_bid: lot.buy_now_price,
      bid_count: lot.bid_count + 2,
      purchased: true,
    })
  })

  it('uses the Buy Now price, not the stored amount, for a buy_now record', () => {
    const state = deriveAuctionState(lot, [{ ...bid(lot.id, 1), kind: 'buy_now' }])
    expect(state.current_bid).toBe(lot.buy_now_price)
  })

  it('reads records without a kind, and kind "bid", as plain bids', () => {
    const legacy = deriveAuctionState(lot, [bid(lot.id, minNextBid(lot))])
    const tagged = deriveAuctionState(lot, [{ ...bid(lot.id, minNextBid(lot)), kind: 'bid' }])
    expect(legacy).toEqual(tagged)
    expect(legacy).toMatchObject({ current_bid: minNextBid(lot), bid_count: lot.bid_count + 1, purchased: false })
  })

  it('closes bidding and Buy Now once purchased', () => {
    const state = deriveAuctionState(lot, [{ ...bid(lot.id, lot.buy_now_price!), kind: 'buy_now' }])
    expect(canBuyNow(state, 'live')).toBe(false)
    expect(validateBid(minNextBid(state), { state, status: 'live' })).toMatchObject({ ok: false, code: 'NOT_LIVE' })
    const unbought = deriveAuctionState(lot, [])
    expect(canBuyNow(unbought, 'live')).toBe(true)
  })
})

describe('buyerStanding', () => {
  const noReserve = vehicles.find((v) => v.reserve_price === null && v.buy_now_price === null)!
  const highReserve = vehicles.find((v) => v.reserve_price !== null && v.reserve_price > minNextBid(v))!
  const withBuyNow = vehicles.find((v) => v.buy_now_price !== null && v.current_bid === null)!

  it('is none without bids of the buyer on this vehicle', () => {
    expect(buyerStanding(noReserve, [], 'live')).toBe('none')
    expect(buyerStanding(noReserve, [bid('other', 999_999)], 'ended')).toBe('none')
  })

  it('is high_bidder while live when the buyer holds the current bid, and none while upcoming', () => {
    expect(buyerStanding(highReserve, [bid(highReserve.id, minNextBid(highReserve))], 'live')).toBe('high_bidder')
    expect(buyerStanding(highReserve, [bid(highReserve.id, minNextBid(highReserve))], 'upcoming')).toBe('none')
  })

  it('is won once ended with no reserve, or with the reserve met', () => {
    expect(buyerStanding(noReserve, [bid(noReserve.id, minNextBid(noReserve))], 'ended')).toBe('won')
    expect(buyerStanding(highReserve, [bid(highReserve.id, highReserve.reserve_price!)], 'ended')).toBe('won')
  })

  it('is ended_reserve_not_met once ended below the reserve', () => {
    expect(buyerStanding(highReserve, [bid(highReserve.id, minNextBid(highReserve))], 'ended')).toBe(
      'ended_reserve_not_met',
    )
  })

  it('is purchased after Buy Now, whatever the status', () => {
    const records: BidRecord[] = [{ ...bid(withBuyNow.id, withBuyNow.buy_now_price!), kind: 'buy_now' }]
    for (const status of ['live', 'ended'] as const) expect(buyerStanding(withBuyNow, records, status)).toBe('purchased')
  })

  it("is none when the buyer's stored bid is below the data's current bid", () => {
    const bidOn = vehicles.find((v) => v.current_bid !== null)!
    expect(buyerStanding(bidOn, [bid(bidOn.id, 1)], 'live')).toBe('none')
  })
})

describe('buildRows', () => {
  it('reuses the precomputed state objects so cards keep stable props across ticks', () => {
    const later = buildRows(vehicles, states, computeOffsetMs(vehicles, NOW), NOW + 1_000)
    for (const row of later) expect(row.state).toBe(states.get(row.vehicle.id))
  })
})

describe('search', () => {
  it('is case-insensitive and needs every word to match some field', () => {
    const fords = withFilters({ q: 'FORD' })
    expect(fords.length).toBeGreaterThan(0)
    const fordTrucks = withFilters({ q: 'ford f-150' })
    expect(fordTrucks.length).toBeGreaterThan(0)
    expect(fordTrucks.length).toBeLessThan(fords.length)
    for (const { vehicle } of fordTrucks) expect(vehicle.model).toBe('F-150')
  })

  it.each([
    ['VIN', (r: InventoryRow) => r.vehicle.vin.toLowerCase()],
    ['lot', (r: InventoryRow) => r.vehicle.lot],
    ['dealership', (r: InventoryRow) => r.vehicle.selling_dealership],
    ['city', (r: InventoryRow) => r.vehicle.city],
  ])('matches on %s', (_, field) => {
    const target = rows[7]
    expect(withFilters({ q: field(target) })).toContain(target)
  })

  it('returns nothing for a query that matches no field', () => {
    expect(withFilters({ q: 'zzzz-no-match' })).toEqual([])
  })
})

describe('filters over the real inventory', () => {
  it.each(AUCTION_STATUSES)('status %s returns a non-empty, exact subset', (status) => {
    const result = withFilters({ status: [status] })
    expect(result.length).toBeGreaterThan(0)
    expect(result).toEqual(rows.filter((r) => r.timing.status === status))
  })

  it('combines multiple statuses as "any of"', () => {
    expect(withFilters({ status: ['live', 'upcoming', 'ended'] })).toHaveLength(200)
  })

  it('shows only live lots with the default filters, and every lot with no status filter', () => {
    const live = filterVehicles(rows, DEFAULT_FILTERS)
    expect(live.length).toBeGreaterThan(0)
    expect(live.length).toBeLessThan(200)
    expect(live).toEqual(rows.filter((r) => r.timing.status === 'live'))
    expect(filterVehicles(rows, { ...DEFAULT_FILTERS, status: [] })).toHaveLength(200)
  })

  it('includes both price bounds, using the displayed price', () => {
    const target = rows.find((r) => r.state.current_bid !== null)!
    const price = displayPrice(target.state)
    expect(price).toBe(target.state.current_bid)
    const exact = withFilters({ minPrice: price, maxPrice: price })
    expect(exact).toContain(target)
    for (const r of exact) expect(displayPrice(r.state)).toBe(price)
    expect(withFilters({ minPrice: price + 1 })).not.toContain(target)
    expect(withFilters({ maxPrice: price - 1 })).not.toContain(target)
  })

  it('uses the starting bid as the price when there are no bids', () => {
    const target = rows.find((r) => r.state.current_bid === null)!
    expect(withFilters({ minPrice: target.vehicle.starting_bid, maxPrice: target.vehicle.starting_bid })).toContain(target)
  })

  it('filters by body, make, title, province, grade and Buy Now', () => {
    const result = withFilters({
      body: ['SUV'],
      make: ['Toyota', 'Honda'],
      title: ['clean'],
      minGrade: 3,
    })
    expect(result.length).toBeGreaterThan(0)
    for (const { vehicle } of result) {
      expect(vehicle.body_style).toBe('SUV')
      expect(['Toyota', 'Honda']).toContain(vehicle.make)
      expect(vehicle.title_status).toBe('clean')
      expect(vehicle.condition_grade).toBeGreaterThanOrEqual(3)
    }
    expect(withFilters({ buyNow: true })).toHaveLength(39)
    const province = vehicles[0].province
    expect(withFilters({ province: [province] })).toHaveLength(vehicles.filter((v) => v.province === province).length)
  })
})

describe('countHiddenByDefaultStatus', () => {
  // Lot A-0002 starts 147 hours before the latest start, so it has ended for the whole life of any anchor.
  const ended = rows.find((r) => r.vehicle.lot === 'A-0002')!

  it('counts a match the Live default hides', () => {
    expect(ended.timing.status).toBe('ended')
    expect(countHiddenByDefaultStatus(rows, { ...DEFAULT_FILTERS, q: ended.vehicle.vin })).toBe(1)
  })

  it('counts only the non-live matches when some matches are live', () => {
    const q = 'ford'
    const all = withFilters({ q })
    const nonLive = all.filter((r) => r.timing.status !== 'live').length
    expect(nonLive).toBeGreaterThan(0)
    expect(nonLive).toBeLessThan(all.length)
    expect(countHiddenByDefaultStatus(rows, { ...DEFAULT_FILTERS, q })).toBe(nonLive)
  })

  it('counts every non-live lot with the default filters', () => {
    const live = rows.filter((r) => r.timing.status === 'live').length
    expect(countHiddenByDefaultStatus(rows, DEFAULT_FILTERS)).toBe(200 - live)
  })

  it('is 0 when the buyer chose the statuses or nothing matches', () => {
    const q = ended.vehicle.vin
    expect(countHiddenByDefaultStatus(rows, { ...DEFAULT_FILTERS, q, status: [] })).toBe(0)
    expect(countHiddenByDefaultStatus(rows, { ...DEFAULT_FILTERS, q, status: ['live', 'upcoming'] })).toBe(0)
    expect(countHiddenByDefaultStatus(rows, { ...DEFAULT_FILTERS, q: 'zzzz-no-match' })).toBe(0)
  })
})

describe('getFacets', () => {
  it('lists the distinct makes and provinces, sorted', () => {
    const facets = getFacets(vehicles)
    const makes = [...new Set(vehicles.map((v) => v.make))].sort()
    expect(facets.makes).toEqual(makes)
    expect(facets.provinces).toEqual([...new Set(vehicles.map((v) => v.province))].sort())
  })
})

describe('sortVehicles', () => {
  it('orders ending soonest as live by end, then upcoming by start, then ended most recent first', () => {
    const sorted = sortVehicles(rows, 'ending')
    expect(sorted).toHaveLength(200)
    const statuses = sorted.map((r) => r.timing.status)
    const firstUpcoming = statuses.indexOf('upcoming')
    const firstEnded = statuses.indexOf('ended')
    expect(statuses.slice(0, firstUpcoming).every((s) => s === 'live')).toBe(true)
    expect(statuses.slice(firstUpcoming, firstEnded).every((s) => s === 'upcoming')).toBe(true)
    expect(statuses.slice(firstEnded).every((s) => s === 'ended')).toBe(true)
    for (let i = 1; i < sorted.length; i++) {
      const [a, b] = [sorted[i - 1].timing, sorted[i].timing]
      if (a.status !== b.status) continue
      if (a.status === 'live') expect(a.endsAt).toBeLessThanOrEqual(b.endsAt)
      if (a.status === 'upcoming') expect(a.startsAt).toBeLessThanOrEqual(b.startsAt)
      if (a.status === 'ended') expect(a.endsAt).toBeGreaterThanOrEqual(b.endsAt)
    }
  })

  it.each([
    ['year', (r: InventoryRow) => -r.vehicle.year],
    ['price_asc', (r: InventoryRow) => displayPrice(r.state)],
    ['price_desc', (r: InventoryRow) => -displayPrice(r.state)],
    ['km', (r: InventoryRow) => r.vehicle.odometer_km],
    ['grade', (r: InventoryRow) => -r.vehicle.condition_grade],
  ] as const)('sorts by %s', (sort, key) => {
    const sorted = sortVehicles(rows, sort)
    for (let i = 1; i < sorted.length; i++) expect(key(sorted[i - 1])).toBeLessThanOrEqual(key(sorted[i]))
  })

  it('breaks ties on lot number, whatever the input order', () => {
    const sorted = sortVehicles([...rows].reverse(), 'grade')
    let ties = 0
    for (let i = 1; i < sorted.length; i++) {
      const [a, b] = [sorted[i - 1].vehicle, sorted[i].vehicle]
      if (a.condition_grade !== b.condition_grade) continue
      ties++
      expect(a.lot.localeCompare(b.lot)).toBeLessThan(0)
    }
    expect(ties).toBeGreaterThan(0)
  })

  it('does not mutate its input', () => {
    const copy = [...rows]
    sortVehicles(rows, 'price_desc')
    expect(rows).toEqual(copy)
  })
})
