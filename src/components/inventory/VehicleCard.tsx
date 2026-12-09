import { memo } from 'react'
import { Link } from 'react-router-dom'
import type { AuctionStatus } from '../../lib/auctionTime'
import { priceLabel, reserveStatus, type AuctionState } from '../../lib/bidding'
import { formatCAD, formatKm, vehicleName } from '../../lib/format'
import { displayPrice, type BuyerStanding } from '../../lib/inventory'
import type { Vehicle } from '../../types/vehicle'
import GradeBadge from '../ui/GradeBadge'
import ReserveChip from '../ui/ReserveChip'
import StatusChip from '../ui/StatusChip'
import TitleBadge from '../ui/TitleBadge'
import './VehicleCard.css'

interface VehicleCardProps {
  vehicle: Vehicle
  state: AuctionState
  startsAt: number
  endsAt: number
  /** Time-based status; changes only when the auction starts or ends, so memoization still holds. */
  status: AuctionStatus
  /** Current inventory query string, handed to the detail page so "Back" can restore the filters. */
  from: string
  standing: BuyerStanding
}

/** Any standing other than none means the buyer has a bid here; Buy Now gets its own label. */
function standingLabel(standing: BuyerStanding): string | null {
  if (standing === 'none') return null
  return standing === 'purchased' ? 'Purchased' : 'Your bid'
}

/**
 * The title link is stretched over the whole card, so the card is one click target with a short
 * accessible name and no nested interactive elements. Memoized on stable props (the vehicle, its
 * state object, fixed timestamps and a standing that only changes with the status), so the 1s clock
 * re-renders the status chip alone.
 */
function VehicleCard({ vehicle, state, startsAt, endsAt, status, from, standing }: VehicleCardProps) {
  const name = vehicleName(vehicle)
  const mine = standingLabel(standing)

  return (
    <article className="vehicle-card">
      {/* Empty alt: the title link right below already names the vehicle, so the photo adds nothing to read. */}
      <img className="vehicle-card__image" src={vehicle.images[0]} alt="" loading="lazy" width={800} height={450} />
      <div className="vehicle-card__body">
        <div className="vehicle-card__chips">
          <StatusChip startsAt={startsAt} endsAt={endsAt} />
          {mine && <span className={`chip vehicle-card__mine vehicle-card__mine--${standing}`}>{mine}</span>}
        </div>
        <h2 className="vehicle-card__title">
          <Link className="vehicle-card__link" to={`/vehicles/${vehicle.id}`} state={{ from }}>
            {name}
          </Link>
        </h2>
        <p className="vehicle-card__meta">
          Lot {vehicle.lot} · {formatKm(vehicle.odometer_km)}
        </p>
        <div className="vehicle-card__badges">
          <GradeBadge grade={vehicle.condition_grade} />
          <TitleBadge status={vehicle.title_status} />
        </div>
        <div className="vehicle-card__price">
          <span className="vehicle-card__price-label">{priceLabel(state, status)}</span>
          <span className="vehicle-card__price-amount">{formatCAD(displayPrice(state))}</span>
          <span className="vehicle-card__bids">
            {state.bid_count} {state.bid_count === 1 ? 'bid' : 'bids'}
          </span>
        </div>
        <ReserveChip status={reserveStatus(state.current_bid, state.reserve_price)} />
        <p className="vehicle-card__seller">
          {vehicle.city}, {vehicle.province}
          <br />
          {vehicle.selling_dealership}
        </p>
      </div>
    </article>
  )
}

export default memo(VehicleCard)
