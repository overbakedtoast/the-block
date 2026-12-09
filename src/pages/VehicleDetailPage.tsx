import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import BidPanel from '../components/bidding/BidPanel'
import MobileBidBar from '../components/bidding/MobileBidBar'
import ConditionSection from '../components/vehicle/ConditionSection'
import Gallery from '../components/vehicle/Gallery'
import SellerCard from '../components/vehicle/SellerCard'
import SpecsTable from '../components/vehicle/SpecsTable'
import StatusChip from '../components/ui/StatusChip'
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
function HeaderStatus({ vehicle, purchased }: { vehicle: Vehicle; purchased: boolean }) {
  const { offsetMs, now } = useAuctionClock()
  const { startsAt, endsAt } = getAuctionTiming(vehicle, offsetMs, now)
  return <StatusChip startsAt={startsAt} endsAt={endsAt} purchased={purchased} />
}

function VehicleDetail({ vehicle }: { vehicle: Vehicle }) {
  const name = vehicleName(vehicle)
  // The buyer's bids, re-read from storage by the bid panel after each write. Held here so the
  // header chip can show a purchase too.
  const [myBids, setMyBids] = useState(() => getAllBids())
  const purchased = deriveAuctionState(vehicle, myBids).purchased === true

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
    <main id="main" tabIndex={-1} className="page detail">
      <BackLink />
      {/* Three blocks in reading order, so on mobile the bid panel follows the header and photos. */}
      <div className="detail__layout">
        <div className="detail__top">
          <header className="detail__header">
            <h1 className="detail__title">{name}</h1>
            <HeaderStatus vehicle={vehicle} purchased={purchased} />
            <p className="detail__meta">
              Lot {vehicle.lot} · VIN <span className="detail__vin">{vehicle.vin}</span> · {vehicle.city},{' '}
              {vehicle.province}
            </p>
          </header>
          <Gallery images={vehicle.images} name={name} />
        </div>
        <div className="detail__summary">
          <BidPanel vehicle={vehicle} myBids={myBids} onBidsChange={setMyBids} />
        </div>
        <div className="detail__rest">
          <SpecsTable vehicle={vehicle} />
          <ConditionSection vehicle={vehicle} />
          <SellerCard vehicle={vehicle} />
        </div>
      </div>
      <MobileBidBar vehicle={vehicle} myBids={myBids} />
    </main>
  )
}
