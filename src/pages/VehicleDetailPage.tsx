import { useEffect, useMemo } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import AuctionSummary from '../components/AuctionSummary'
import ConditionSection from '../components/ConditionSection'
import Gallery from '../components/Gallery'
import SellerCard from '../components/SellerCard'
import SpecsTable from '../components/SpecsTable'
import StatusChip from '../components/StatusChip'
import { getVehicleById } from '../data/vehicles'
import { useAuctionClock } from '../hooks/useAuctionClock'
import { getAuctionTiming } from '../lib/auctionTime'
import { vehicleName } from '../lib/format'
import { deriveAuctionState } from '../lib/inventory'
import { getAllBids } from '../lib/storage'
import type { Vehicle } from '../types/vehicle'
import NotFound from './NotFound'
import './VehicleDetailPage.css'

export default function VehicleDetailPage() {
  const { id = '' } = useParams()
  const vehicle = getVehicleById(id)
  if (!vehicle) return <NotFound />
  // Keyed by id so the gallery and auction state start fresh when the buyer opens another vehicle.
  return <VehicleDetail key={vehicle.id} vehicle={vehicle} />
}

/** The inventory card passes { from: location.search } so Back can restore the buyer's filters. */
function BackLink() {
  const state: unknown = useLocation().state
  const from = state && typeof state === 'object' && 'from' in state ? state.from : undefined
  return typeof from === 'string' ? (
    <Link className="detail__back" to={{ pathname: '/', search: from }}>
      <span aria-hidden="true">← </span>Back to results
    </Link>
  ) : (
    <Link className="detail__back" to="/">
      <span aria-hidden="true">← </span>Browse inventory
    </Link>
  )
}

/** Reads the clock itself, so only the chip, not the whole page, re-renders on each tick. */
function HeaderStatus({ vehicle }: { vehicle: Vehicle }) {
  const { offsetMs, now } = useAuctionClock()
  const { startsAt, endsAt } = getAuctionTiming(vehicle, offsetMs, now)
  return <StatusChip startsAt={startsAt} endsAt={endsAt} />
}

function VehicleDetail({ vehicle }: { vehicle: Vehicle }) {
  const name = vehicleName(vehicle)
  const state = useMemo(() => deriveAuctionState(vehicle, getAllBids()), [vehicle])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [vehicle.id])

  useEffect(() => {
    const previous = document.title
    document.title = `${name} · Lot ${vehicle.lot} · The Block`
    return () => {
      document.title = previous
    }
  }, [name, vehicle.lot])

  return (
    <main className="page detail">
      <BackLink />
      {/* Three blocks in reading order, so on mobile the summary follows the header and photos. */}
      <div className="detail__layout">
        <div className="detail__top">
          <header className="detail__header">
            <h1 className="detail__title">{name}</h1>
            <HeaderStatus vehicle={vehicle} />
            <p className="detail__meta">
              Lot {vehicle.lot} · VIN <span className="detail__vin">{vehicle.vin}</span> · {vehicle.city},{' '}
              {vehicle.province}
            </p>
          </header>
          <Gallery images={vehicle.images} name={name} />
        </div>
        <div className="detail__summary">
          <AuctionSummary vehicle={vehicle} state={state} />
        </div>
        <div className="detail__rest">
          <SpecsTable vehicle={vehicle} />
          <ConditionSection vehicle={vehicle} />
          <SellerCard vehicle={vehicle} />
        </div>
      </div>
    </main>
  )
}
