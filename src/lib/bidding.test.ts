import { describe, expect, it } from 'vitest'
import { getVehicleById, vehicles } from '../data/vehicles'
import { computeOffsetMs, getAuctionTiming, type AuctionStatus } from './auctionTime'
import {
  canBuyNow,
  hasBidRoom,
  incrementFor,
  minNextBid,
  parseBidInput,
  priceLabel,
  quickBids,
  reserveStatus,
  validateBid,
  validateBuyNow,
  type AuctionState,
  type BidContext,
} from './bidding'
import { formatCAD } from './format'

const NOW = Date.UTC(2026, 11, 8, 15, 30)

function state(overrides: Partial<AuctionState> = {}): AuctionState {
  return { starting_bid: 10_000, current_bid: null, bid_count: 0, reserve_price: 15_000, buy_now_price: null, ...overrides }
}

function ctx(s: AuctionState, status: AuctionStatus = 'live'): BidContext {
  return { state: s, status }
}

describe('incrementFor', () => {
  it.each([
    [0, 100],
    [4_999, 100],
    [5_000, 250],
    [19_999, 250],
    [20_000, 500],
    [49_999, 500],
    [50_000, 1_000],
    [77_000, 1_000],
  ])('%d -> %d', (amount, expected) => {
    expect(incrementFor(amount)).toBe(expected)
  })
})

describe('minNextBid', () => {
  it('is the starting bid when there are no bids', () => {
    expect(minNextBid(state())).toBe(10_000)
  })

  it('is the current bid plus its tier increment', () => {
    expect(minNextBid(state({ current_bid: 4_999, bid_count: 3 }))).toBe(5_099)
    expect(minNextBid(state({ current_bid: 20_000, bid_count: 3 }))).toBe(20_500)
    expect(minNextBid(state({ current_bid: 50_000, bid_count: 3 }))).toBe(51_000)
  })
})

describe('quickBids', () => {
  it('steps by the increment of the minimum bid', () => {
    expect(quickBids(state({ current_bid: 4_900, bid_count: 1 }))).toEqual([5_000, 5_250, 5_500])
    expect(quickBids(state())).toEqual([10_000, 10_250, 10_500])
  })

  it('omits amounts at or above the Buy Now price', () => {
    expect(quickBids(state({ buy_now_price: 10_500 }))).toEqual([10_000, 10_250])
    expect(quickBids(state({ buy_now_price: 10_000 }))).toEqual([])
  })

  it('offers nothing on lot D-0042, whose minimum bid already reaches Buy Now', () => {
    const lot = getVehicleById('ddf89062-1b82-4428-8c18-f7406b0300be')!
    expect(lot).toMatchObject({ lot: 'D-0042', current_bid: 32_500, buy_now_price: 33_000 })
    expect(quickBids(lot)).toEqual([])
    expect(validateBid(minNextBid(lot), ctx(lot))).toMatchObject({ ok: false, code: 'AT_OR_ABOVE_BUY_NOW' })
    expect(canBuyNow(lot, 'live')).toBe(true)
  })

  it('only offers amounts that validateBid accepts, for all 200 vehicles while live', () => {
    expect(vehicles).toHaveLength(200)
    for (const v of vehicles) {
      for (const amount of quickBids(v)) expect(validateBid(amount, ctx(v))).toEqual({ ok: true })
    }
  })
})

describe('validateBid', () => {
  const s = state({ current_bid: 10_000, bid_count: 2 }) // min next 10,250, ceiling 30,750

  it('accepts the minimum and the ceiling', () => {
    expect(validateBid(10_250, ctx(s))).toEqual({ ok: true })
    expect(validateBid(30_750, ctx(s))).toEqual({ ok: true })
  })

  it.each(['upcoming', 'ended'] as const)('rejects any bid when %s, before checking the amount', (status) => {
    expect(validateBid(Number.NaN, ctx(s, status))).toMatchObject({ ok: false, code: 'NOT_LIVE' })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects %d as NOT_A_NUMBER', (amount) => {
    expect(validateBid(amount, ctx(s))).toMatchObject({ ok: false, code: 'NOT_A_NUMBER' })
  })

  it.each([0, -0.5, -10_250])('rejects %d as NOT_POSITIVE, without mentioning cents', (amount) => {
    expect(validateBid(amount, ctx(s))).toEqual({ ok: false, code: 'NOT_POSITIVE', message: 'Enter a bid greater than $0.' })
  })

  it('rejects a fractional amount as NOT_WHOLE_DOLLARS', () => {
    expect(validateBid(10_250.5, ctx(s))).toMatchObject({ ok: false, code: 'NOT_WHOLE_DOLLARS' })
  })

  it('rejects a bid under the minimum and states the minimum', () => {
    const result = validateBid(10_249, ctx(s))
    expect(result).toMatchObject({ ok: false, code: 'BELOW_MINIMUM' })
    expect(!result.ok && result.message).toContain(formatCAD(10_250))
  })

  it('rejects a bid at or above Buy Now with a hint, before the ceiling check', () => {
    const withBuyNow = state({ current_bid: 10_000, bid_count: 2, buy_now_price: 20_000 })
    for (const amount of [20_000, 200_000]) {
      const result = validateBid(amount, ctx(withBuyNow))
      expect(result).toEqual({
        ok: false,
        code: 'AT_OR_ABOVE_BUY_NOW',
        message: `That's at or above the Buy Now price of ${formatCAD(20_000)} - use Buy Now instead.`,
      })
    }
    expect(validateBid(19_999, ctx(withBuyNow))).toEqual({ ok: true })
  })

  it('rejects a bid more than 3x the minimum as a likely typo', () => {
    expect(validateBid(30_751, ctx(s))).toMatchObject({ ok: false, code: 'ABOVE_CEILING' })
    expect(validateBid(102_500, ctx(s))).toMatchObject({ ok: false, code: 'ABOVE_CEILING' })
  })

  it('never lets the reserve change any outcome or message, across the real inventory', () => {
    for (const v of vehicles) {
      const min = minNextBid(v)
      const amounts = [Number.NaN, 1.5, min - 1, min, 3 * min, 3 * min + 1, 10 * min]
      for (const status of ['live', 'ended'] as const) {
        for (const amount of amounts) {
          const withReserve = validateBid(amount, { state: { ...v, reserve_price: 1_234_567 }, status })
          const noReserve = validateBid(amount, { state: { ...v, reserve_price: null }, status })
          expect(withReserve).toEqual(noReserve)
        }
      }
    }
  })
})

describe('reserveStatus', () => {
  it('is none without a reserve, met at or above it, otherwise not met', () => {
    expect(reserveStatus(null, null)).toBe('none')
    expect(reserveStatus(50_000, null)).toBe('none')
    expect(reserveStatus(null, 10_000)).toBe('not_met')
    expect(reserveStatus(9_999, 10_000)).toBe('not_met')
    expect(reserveStatus(10_000, 10_000)).toBe('met')
  })

  it('matches the real inventory: 60 without reserve, 4 already met', () => {
    const counts = { met: 0, not_met: 0, none: 0 }
    for (const v of vehicles) counts[reserveStatus(v.current_bid, v.reserve_price)]++
    expect(counts).toEqual({ met: 4, not_met: 136, none: 60 })
  })
})

describe('canBuyNow', () => {
  const withBuyNow = state({ buy_now_price: 20_000 })

  it('needs a Buy Now price, a live auction and a current bid below it', () => {
    expect(canBuyNow(withBuyNow, 'live')).toBe(true)
    expect(canBuyNow(state(), 'live')).toBe(false)
    expect(canBuyNow(withBuyNow, 'upcoming')).toBe(false)
    expect(canBuyNow(withBuyNow, 'ended')).toBe(false)
    expect(canBuyNow({ ...withBuyNow, current_bid: 19_999 }, 'live')).toBe(true)
    expect(canBuyNow({ ...withBuyNow, current_bid: 20_000 }, 'live')).toBe(false)
  })

  it('is never true for a non-live vehicle in the real inventory', () => {
    const offset = computeOffsetMs(vehicles, NOW)
    let eligible = 0
    for (const v of vehicles) {
      const { status } = getAuctionTiming(v, offset, NOW)
      if (status !== 'live') expect(canBuyNow(v, status)).toBe(false)
      else if (canBuyNow(v, status)) eligible++
    }
    expect(eligible).toBeGreaterThan(0)
  })
})

describe('real inventory', () => {
  it('has a minimum next bid at or above the starting bid for all 200 vehicles', () => {
    expect(vehicles).toHaveLength(200)
    for (const v of vehicles) expect(minNextBid(v)).toBeGreaterThanOrEqual(v.starting_bid)
  })
})

describe('parseBidInput', () => {
  it.each([
    ['21500', 21_500],
    ['21,500', 21_500],
    ['$21,500', 21_500],
    [' 21500 ', 21_500],
    ['$ 21,500', 21_500],
    ['21500.50', 21_500.5],
    ['-5', -5],
  ])('reads %j as %d', (text, expected) => {
    expect(parseBidInput(text)).toBe(expected)
  })

  it.each(['', '   ', '$', 'abc', '21k', '1e5', '0x10', '21 500', '$$21500'])('reads %j as NaN', (text) => {
    expect(parseBidInput(text)).toBeNaN()
  })

  it('feeds validateBid the right error codes', () => {
    const live = ctx(state())
    expect(validateBid(parseBidInput(''), live)).toMatchObject({ code: 'NOT_A_NUMBER' })
    expect(validateBid(parseBidInput('ten thousand'), live)).toMatchObject({ code: 'NOT_A_NUMBER' })
    expect(validateBid(parseBidInput('10,000.50'), live)).toMatchObject({ code: 'NOT_WHOLE_DOLLARS' })
    expect(validateBid(parseBidInput('$10,000'), live)).toEqual({ ok: true })
  })
})

describe('hasBidRoom', () => {
  it('is true without Buy Now and while the minimum is below it', () => {
    expect(hasBidRoom(state())).toBe(true)
    expect(hasBidRoom(state({ buy_now_price: 10_001 }))).toBe(true)
    expect(hasBidRoom(state({ buy_now_price: 10_000 }))).toBe(false)
  })

  it('is false on lot D-0042 and agrees with quickBids for all 200 vehicles', () => {
    expect(hasBidRoom(getVehicleById('ddf89062-1b82-4428-8c18-f7406b0300be')!)).toBe(false)
    for (const v of vehicles) expect(hasBidRoom(v)).toBe(quickBids(v).length > 0)
  })
})

describe('after a Buy Now purchase', () => {
  const bought = state({ current_bid: 20_000, bid_count: 3, buy_now_price: 20_000, purchased: true })

  it('validateBid refuses any bid as NOT_LIVE, even while the auction is live', () => {
    expect(validateBid(10_000, ctx(bought))).toEqual({
      ok: false,
      code: 'NOT_LIVE',
      message: 'You bought this vehicle with Buy Now, so bidding is closed.',
    })
  })

  it('canBuyNow is false even if the Buy Now price were still above the current bid', () => {
    expect(canBuyNow(bought, 'live')).toBe(false)
    expect(canBuyNow({ ...bought, current_bid: 15_000 }, 'live')).toBe(false)
    expect(canBuyNow({ ...bought, current_bid: 15_000, purchased: false }, 'live')).toBe(true)
  })
})

describe('validateBuyNow', () => {
  const s = state({ current_bid: 15_000, bid_count: 2, buy_now_price: 20_000 })

  it('accepts while canBuyNow holds', () => {
    expect(validateBuyNow(s, 'live')).toEqual({ ok: true })
  })

  it('refuses once purchased, once not live, or once bids reach Buy Now', () => {
    expect(validateBuyNow({ ...s, purchased: true }, 'live')).toMatchObject({ ok: false, code: 'NOT_LIVE' })
    expect(validateBuyNow(s, 'ended')).toMatchObject({ ok: false, code: 'BUY_NOW_UNAVAILABLE' })
    expect(validateBuyNow({ ...s, current_bid: 20_000 }, 'live')).toMatchObject({ ok: false, code: 'BUY_NOW_UNAVAILABLE' })
  })
})

describe('priceLabel', () => {
  it('is Starting bid without bids, whatever the status', () => {
    for (const status of ['upcoming', 'live', 'ended'] as const) expect(priceLabel(state(), status)).toBe('Starting bid')
  })

  it('is Current bid while bids are open and Final price once ended or purchased', () => {
    const bid = state({ current_bid: 12_000, bid_count: 1 })
    expect(priceLabel(bid, 'live')).toBe('Current bid')
    expect(priceLabel(bid, 'ended')).toBe('Final price')
    expect(priceLabel({ ...bid, purchased: true }, 'live')).toBe('Final price')
  })
})
