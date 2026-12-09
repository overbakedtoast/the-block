import { useAuctionClock } from '../hooks/useAuctionClock'
import { getAuctionTiming } from '../lib/auctionTime'
import { reserveStatus, type AuctionState } from '../lib/bidding'
import { formatCAD } from '../lib/format'
import { displayPrice } from '../lib/inventory'
import type { Vehicle } from '../types/vehicle'
import ReserveChip from './ReserveChip'
import StatusChip from './StatusChip'
import './AuctionSummary.css'

interface AuctionSummaryProps {
  vehicle: Vehicle
  state: AuctionState
}

/** Read-only auction status and price. Reads the clock itself, so the rest of the page does not tick. */
export default function AuctionSummary({ vehicle, state }: AuctionSummaryProps) {
  const { offsetMs, now } = useAuctionClock()
  const { startsAt, endsAt } = getAuctionTiming(vehicle, offsetMs, now)
  const hasBids = state.current_bid !== null

  return (
    <section className="auction-summary" aria-labelledby="auction-heading">
      <h2 id="auction-heading" className="visually-hidden">
        Auction
      </h2>
      <StatusChip startsAt={startsAt} endsAt={endsAt} />
      <div className="auction-summary__price">
        <span className="auction-summary__label">{hasBids ? 'Current bid' : 'Starting bid'}</span>
        <span className="auction-summary__amount">{formatCAD(displayPrice(state))}</span>
        <span className="auction-summary__bids">
          {state.bid_count} {state.bid_count === 1 ? 'bid' : 'bids'}
        </span>
      </div>
      <ReserveChip status={reserveStatus(state.current_bid, state.reserve_price)} />
      {state.buy_now_price !== null && (
        <p className="auction-summary__buy-now">
          Buy Now <strong>{formatCAD(state.buy_now_price)}</strong>
        </p>
      )}
    </section>
  )
}
