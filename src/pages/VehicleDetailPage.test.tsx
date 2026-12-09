import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, type InitialEntry } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { vehicles } from '../data/vehicles'
import { AuctionClockProvider } from '../hooks/useAuctionClock'
import { minNextBid } from '../lib/bidding'
import { formatCAD, formatKm, vehicleName } from '../lib/format'
import { deriveAuctionState } from '../lib/inventory'
import { addBid, clearBids } from '../lib/storage'
import type { Vehicle } from '../types/vehicle'
import InventoryPage from './InventoryPage'
import VehicleDetailPage from './VehicleDetailPage'

function renderDetail(entry: InitialEntry) {
  return render(
    <MemoryRouter initialEntries={[entry]} useTransitions={false}>
      <AuctionClockProvider>
        <Routes>
          <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
        </Routes>
      </AuctionClockProvider>
    </MemoryRouter>,
  )
}

const pick = (predicate: (v: Vehicle) => boolean) => {
  const vehicle = vehicles.find(predicate)
  if (!vehicle) throw new Error('no vehicle in the data matches')
  return vehicle
}
const shownPrice = (v: Vehicle) => v.current_bid ?? v.starting_bid

let scrollTo: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  clearBids()
})
afterEach(() => {
  scrollTo.mockRestore()
  clearBids()
})

describe('VehicleDetailPage', () => {
  it('shows the header facts, sets the document title and scrolls to the top', () => {
    const vehicle = vehicles[0]
    document.title = 'Before'
    const { unmount } = renderDetail(`/vehicles/${vehicle.id}`)

    expect(screen.getByRole('heading', { level: 1, name: vehicleName(vehicle) })).toBeInTheDocument()
    expect(screen.getByText(vehicle.vin)).toHaveClass('detail__vin')
    expect(screen.getByText(`Lot ${vehicle.lot}`, { exact: false })).toHaveTextContent(
      `${vehicle.city}, ${vehicle.province}`,
    )
    const heading = screen.getByRole('heading', { level: 1 })
    const header = heading.closest('header')!
    expect(within(header).getByText(/^(Live · Ends in|Starts in|Ended)/)).toBeInTheDocument()
    const gallery = screen.getByRole('region', { name: 'Photo gallery' })
    expect(heading.compareDocumentPosition(gallery) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.title).toBe(`${vehicleName(vehicle)} · Lot ${vehicle.lot} · The Block`)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)

    unmount()
    expect(document.title).toBe('Before')
  })

  it('lists the specs with human labels and readable values', () => {
    const vehicle = pick((v) => v.fuel_type === 'gasoline' && v.transmission === 'CVT' && v.body_style === 'SUV')
    renderDetail(`/vehicles/${vehicle.id}`)

    const specs = screen.getByRole('region', { name: 'Specifications' })
    expect(within(specs).getAllByRole('term').map((el) => el.textContent)).toEqual([
      'Engine',
      'Transmission',
      'Drivetrain',
      'Fuel type',
      'Odometer',
      'Body style',
      'Exterior colour',
      'Interior colour',
    ])
    expect(within(specs).getAllByRole('definition').map((el) => el.textContent)).toEqual([
      vehicle.engine,
      'CVT',
      vehicle.drivetrain,
      'Gasoline',
      formatKm(vehicle.odometer_km),
      'SUV',
      vehicle.exterior_color,
      vehicle.interior_color,
    ])
  })

  it('steps through six photos with thumbnails and the arrow keys, wrapping at the end', async () => {
    const user = userEvent.setup()
    const vehicle = pick((v) => v.images.length === 6)
    const name = vehicleName(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    const mainImage = () => screen.getByRole('img', { name: /photo \d of 6$/ })

    expect(mainImage()).toHaveAccessibleName(`${name}, photo 1 of 6`)
    expect(screen.getByText('1 / 6')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Show photo \d of 6$/ })).toHaveLength(6)

    await user.click(screen.getByRole('button', { name: 'Show photo 6 of 6' }))
    expect(mainImage()).toHaveAccessibleName(`${name}, photo 6 of 6`)
    expect(mainImage()).toHaveAttribute('src', vehicle.images[5])
    expect(screen.getByText('6 / 6')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show photo 6 of 6' })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'Show photo 1 of 6' })).not.toHaveAttribute('aria-current')

    screen.getByRole('region', { name: 'Photo gallery' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(mainImage()).toHaveAccessibleName(`${name}, photo 1 of 6`)
    expect(mainImage()).toHaveAttribute('src', vehicle.images[0])
    expect(screen.getByText('1 / 6')).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    expect(mainImage()).toHaveAttribute('src', vehicle.images[1])
    expect(screen.getByText('2 / 6')).toBeInTheDocument()

    // Alt+Arrow is the browser's back/forward shortcut, so the gallery leaves it alone.
    await user.keyboard('{Alt>}{ArrowRight}{/Alt}')
    expect(mainImage()).toHaveAttribute('src', vehicle.images[1])
    expect(screen.getByText('2 / 6')).toBeInTheDocument()
  })

  it('wraps both ways with three photos and the prev/next buttons', async () => {
    const user = userEvent.setup()
    const vehicle = pick((v) => v.images.length === 3)
    renderDetail(`/vehicles/${vehicle.id}`)
    const mainImage = () => screen.getByRole('img', { name: /photo \d of 3$/ })

    expect(screen.getAllByRole('button', { name: /^Show photo \d of 3$/ })).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Previous photo' }))
    expect(mainImage()).toHaveAttribute('src', vehicle.images[2])
    expect(screen.getByText('3 / 3')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next photo' }))
    expect(mainImage()).toHaveAttribute('src', vehicle.images[0])

    screen.getByRole('region', { name: 'Photo gallery' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByText('3 / 3')).toBeInTheDocument()
  })

  it('shows "No damage reported" and "Clean title" for a clean vehicle with no damage notes', () => {
    const vehicle = pick((v) => v.damage_notes.length === 0 && v.title_status === 'clean')
    renderDetail(`/vehicles/${vehicle.id}`)
    const condition = screen.getByRole('region', { name: 'Condition' })

    expect(within(condition).getByText('No damage reported')).toBeInTheDocument()
    expect(within(condition).getByText('Clean title')).toBeInTheDocument()
    expect(within(condition).getByText(vehicle.condition_report)).toBeInTheDocument()
    expect(within(condition).queryByRole('note')).not.toBeInTheDocument()
  })

  it('warns about a salvage title and lists the damage notes', () => {
    const vehicle = pick((v) => v.title_status === 'salvage' && v.damage_notes.length > 0)
    renderDetail(`/vehicles/${vehicle.id}`)
    const condition = screen.getByRole('region', { name: 'Condition' })

    const warning = within(condition).getByRole('note')
    expect(warning).toHaveTextContent('Salvage title')
    expect(warning).toHaveTextContent('declared this vehicle a total loss')
    expect(within(condition).getAllByRole('listitem').map((li) => li.textContent)).toEqual(vehicle.damage_notes)
  })

  it('explains a rebuilt title', () => {
    const vehicle = pick((v) => v.title_status === 'rebuilt')
    renderDetail(`/vehicles/${vehicle.id}`)
    expect(screen.getByRole('note')).toHaveTextContent('Rebuilt title')
    expect(screen.getByRole('note')).toHaveTextContent('repaired and re-inspected')
  })

  it('shows the seller', () => {
    const vehicle = vehicles[3]
    renderDetail(`/vehicles/${vehicle.id}`)
    const seller = screen.getByRole('region', { name: 'Seller' })
    expect(seller).toHaveTextContent(vehicle.selling_dealership)
    expect(seller).toHaveTextContent(`${vehicle.city}, ${vehicle.province}`)
  })

  it('summarizes the auction with the Buy Now price when there is one', () => {
    const vehicle = pick((v) => v.buy_now_price !== null && v.current_bid !== null)
    renderDetail(`/vehicles/${vehicle.id}`)
    const summary = screen.getByRole('region', { name: 'Auction' })

    expect(summary).toHaveTextContent('Current bid')
    expect(summary).toHaveTextContent(formatCAD(vehicle.current_bid!))
    expect(summary).toHaveTextContent(`${vehicle.bid_count} ${vehicle.bid_count === 1 ? 'bid' : 'bids'}`)
    expect(summary).toHaveTextContent(`Buy Now ${formatCAD(vehicle.buy_now_price!)}`)
    expect(within(summary).getByText(/^(Live · Ends in|Starts in|Ended)/)).toBeInTheDocument()
    expect(within(summary).getByText(/^(Reserve met|Reserve not met|No reserve)$/)).toBeInTheDocument()
  })

  it('shows the starting bid and no Buy Now line when there are no bids and no Buy Now price', () => {
    const vehicle = pick((v) => v.buy_now_price === null && v.current_bid === null)
    renderDetail(`/vehicles/${vehicle.id}`)
    const summary = screen.getByRole('region', { name: 'Auction' })

    expect(summary).toHaveTextContent('Starting bid')
    expect(summary).toHaveTextContent(formatCAD(vehicle.starting_bid))
    expect(summary).not.toHaveTextContent('Buy Now')
  })

  it("applies the buyer's stored bid: current bid, bid count and reserve status", () => {
    const vehicle = pick((v) => v.reserve_price !== null && (v.current_bid ?? 0) < v.reserve_price)
    const amount = Math.max(vehicle.reserve_price!, minNextBid(deriveAuctionState(vehicle, [])))
    expect(addBid({ vehicleId: vehicle.id, amount, placedAt: '2026-12-08T15:30:00.000Z' })).toBe(true)

    renderDetail(`/vehicles/${vehicle.id}`)
    const summary = screen.getByRole('region', { name: 'Auction' })

    expect(summary).toHaveTextContent(`Current bid${formatCAD(amount)}`)
    const bids = vehicle.bid_count + 1
    expect(summary).toHaveTextContent(`${bids} ${bids === 1 ? 'bid' : 'bids'}`)
    expect(within(summary).getByText('Reserve met')).toBeInTheDocument()
  })

  it('never shows the reserve amount', () => {
    const vehicle = pick(
      (v) => v.reserve_price !== null && v.reserve_price !== shownPrice(v) && v.reserve_price !== v.buy_now_price,
    )
    renderDetail(`/vehicles/${vehicle.id}`)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(formatCAD(vehicle.reserve_price!))
  })

  it('links back to the filtered results when the inventory passed its query', () => {
    renderDetail({ pathname: `/vehicles/${vehicles[0].id}`, state: { from: '?q=ford' } })
    expect(screen.getByRole('link', { name: 'Back to results' })).toHaveAttribute('href', '/?q=ford')
  })

  it('carries the inventory query from a card to the Back to results link', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/?q=ford']} useTransitions={false}>
        <AuctionClockProvider>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
            <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          </Routes>
        </AuctionClockProvider>
      </MemoryRouter>,
    )

    const firstCard = screen.getAllByRole('article')[0]
    await user.click(within(firstCard).getByRole('link'))

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to results' })).toHaveAttribute('href', '/?q=ford')
  })

  it('links to the inventory when opened directly', () => {
    renderDetail(`/vehicles/${vehicles[0].id}`)
    expect(screen.getByRole('link', { name: 'Browse inventory' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: 'Back to results' })).not.toBeInTheDocument()
  })

  it('shows the not-found page for an unknown id', () => {
    renderDetail('/vehicles/not-a-real-id')
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})
