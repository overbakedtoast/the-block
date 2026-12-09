import type { AuctionStatus } from './auctionTime'
import { formatCAD } from './format'

/**
 * The bid-relevant slice of a vehicle. deriveAuctionState (inventory.ts) builds it from a vehicle plus
 * the buyer's stored bids; a Vehicle also satisfies it directly, as a lot the buyer has not bought.
 */
export interface AuctionState {
  starting_bid: number
  current_bid: number | null
  bid_count: number
  reserve_price: number | null
  buy_now_price: number | null
  /** True once the buyer has used Buy Now; absent means false. Bidding and Buy Now are then closed. */
  purchased?: boolean
}

export type BidErrorCode =
  | 'NOT_LIVE'
  | 'NOT_A_NUMBER'
  | 'NOT_POSITIVE'
  | 'NOT_WHOLE_DOLLARS'
  | 'BELOW_MINIMUM'
  | 'AT_OR_ABOVE_BUY_NOW'
  | 'ABOVE_CEILING'
  | 'BUY_NOW_UNAVAILABLE'

export type BidValidation = { ok: true } | { ok: false; code: BidErrorCode; message: string }

export interface BidContext {
  state: AuctionState
  status: AuctionStatus
}

export type ReserveStatus = 'met' | 'not_met' | 'none'

/** A bid more than this many times the minimum is treated as a typo (e.g. an extra zero). */
export const CEILING_MULTIPLIER = 3

/** Tiered increment in whole CAD dollars, based on the amount being bid over. */
export function incrementFor(amount: number): number {
  if (amount < 5_000) return 100
  if (amount < 20_000) return 250
  if (amount < 50_000) return 500
  return 1_000
}

export function minNextBid(state: AuctionState): number {
  return state.current_bid === null ? state.starting_bid : state.current_bid + incrementFor(state.current_bid)
}

/**
 * Quick-bid buttons: the minimum, then one and two increments above it. Amounts at or above the
 * Buy Now price are omitted (validateBid would reject them), so the list can be empty.
 */
export function quickBids(state: AuctionState): number[] {
  const min = minNextBid(state)
  const inc = incrementFor(min)
  const amounts = [min, min + inc, min + 2 * inc]
  const buyNow = state.buy_now_price
  return buyNow === null ? amounts : amounts.filter((amount) => amount < buyNow)
}

/**
 * Reads a typed bid: surrounding spaces, a leading "$" and thousands commas are accepted
 * ("$21,500" -> 21500). Empty or garbage gives NaN (validateBid: NOT_A_NUMBER); decimals are kept,
 * so "21500.50" reaches validateBid as NOT_WHOLE_DOLLARS instead of being rounded silently.
 */
export function parseBidInput(text: string): number {
  const cleaned = text.trim().replace(/^\$\s*/, '').replace(/,/g, '')
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN
}

/** False when the minimum bid has reached Buy Now, so no bid can be valid and only Buy Now is left. */
export function hasBidRoom(state: AuctionState): boolean {
  return state.buy_now_price === null || minNextBid(state) < state.buy_now_price
}

function fail(code: BidErrorCode, message: string): BidValidation {
  return { ok: false, code, message }
}

/** Checks in order: not purchased, live, whole positive dollars, minimum, Buy Now, typo ceiling. Messages never reveal the reserve. */
export function validateBid(amount: number, ctx: BidContext): BidValidation {
  if (ctx.state.purchased) return fail('NOT_LIVE', 'You bought this vehicle with Buy Now, so bidding is closed.')
  if (ctx.status !== 'live') return fail('NOT_LIVE', 'Bidding is only open while the auction is live.')
  if (!Number.isFinite(amount)) return fail('NOT_A_NUMBER', 'Enter a bid amount in dollars.')
  if (amount <= 0) return fail('NOT_POSITIVE', 'Enter a bid greater than $0.')
  if (!Number.isInteger(amount)) {
    return fail('NOT_WHOLE_DOLLARS', 'Bids must be a whole-dollar amount, with no cents.')
  }
  const min = minNextBid(ctx.state)
  if (amount < min) return fail('BELOW_MINIMUM', `The minimum bid is ${formatCAD(min)}.`)
  const buyNowPrice = ctx.state.buy_now_price
  if (buyNowPrice !== null && amount >= buyNowPrice) {
    return fail(
      'AT_OR_ABOVE_BUY_NOW',
      `That's at or above the Buy Now price of ${formatCAD(buyNowPrice)} - use Buy Now instead.`,
    )
  }
  const ceiling = CEILING_MULTIPLIER * min
  if (amount > ceiling) {
    return fail('ABOVE_CEILING', `That's more than ${CEILING_MULTIPLIER}x the minimum bid. Check the amount for an extra zero.`)
  }
  return { ok: true }
}

/** Never exposes the reserve amount, only whether it has been reached. */
export function reserveStatus(currentBid: number | null, reservePrice: number | null): ReserveStatus {
  if (reservePrice === null) return 'none'
  return currentBid !== null && currentBid >= reservePrice ? 'met' : 'not_met'
}

export function canBuyNow(state: AuctionState, status: AuctionStatus): boolean {
  return (
    !state.purchased &&
    state.buy_now_price !== null &&
    status === 'live' &&
    (state.current_bid ?? 0) < state.buy_now_price
  )
}

/** Checks a Buy Now at confirm time; it may have lapsed since the button was shown. */
export function validateBuyNow(state: AuctionState, status: AuctionStatus): BidValidation {
  if (state.purchased) return fail('NOT_LIVE', 'You already bought this vehicle.')
  if (!canBuyNow(state, status)) return fail('BUY_NOW_UNAVAILABLE', 'Buy Now is no longer available for this vehicle.')
  return { ok: true }
}

/** The label above the price on a card and in the bid panel. */
export function priceLabel(state: AuctionState, status: AuctionStatus): string {
  if (state.current_bid === null) return 'Starting bid'
  return state.purchased || status === 'ended' ? 'Final price' : 'Current bid'
}
