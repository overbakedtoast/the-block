import { describe, expect, it } from 'vitest'
import { vehicles } from '../data/vehicles'
import { computeOffsetMs } from './auctionTime'
import {
  AUCTION_STATUSES,
  DEFAULT_FILTERS,
  buildRows,
  countActiveFilters,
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

const withFilters = (patch: Partial<Filters>) => filterVehicles(rows, { ...DEFAULT_FILTERS, ...patch })
const bid = (vehicleId: string, amount: number): BidRecord => ({ vehicleId, amount, placedAt: '2026-12-08T15:30:00.000Z' })

describe('parseFilters / serializeFilters', () => {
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
