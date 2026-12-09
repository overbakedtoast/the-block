import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, type InitialEntry } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { vehicles } from '../data/vehicles'
import { AuctionClockProvider } from '../hooks/useAuctionClock'
import { AUCTION_DURATION_MS, HOUR_MS, parseAuctionStart } from '../lib/auctionTime'
import { hasBidRoom, incrementFor, minNextBid, quickBids } from '../lib/bidding'
import { formatCAD, formatDateTime, formatKm, vehicleName } from '../lib/format'
import { deriveAuctionState } from '../lib/inventory'
import { KEY_PREFIX, addBid, clearBids, clearDemoData, createMemoryStore, getAllBids, getAnchor, getDefaultStore, setAnchor } from '../lib/storage'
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

/**
 * Stores a time anchor that puts `vehicle` at a chosen point in its auction, so a test can use any
 * real lot. msFromEnd > 0: live with that long left; < 0: ended that long ago. The clock provider
 * reuses the anchor because it was created just now.
 */
function anchorAt(vehicle: Vehicle, msFromEnd: number) {
  const now = Date.now()
  setAnchor({ offsetMs: now + msFromEnd - AUCTION_DURATION_MS - parseAuctionStart(vehicle.auction_start), createdAt: now })
}
const liveFor = (vehicle: Vehicle, msLeft = HOUR_MS) => anchorAt(vehicle, msLeft)
const endedAgo = (vehicle: Vehicle, ms = HOUR_MS) => anchorAt(vehicle, -ms)
const startsIn = (vehicle: Vehicle, ms = HOUR_MS) => anchorAt(vehicle, AUCTION_DURATION_MS + ms)

const LOT_D0042 = 'ddf89062-1b82-4428-8c18-f7406b0300be'

let scrollTo: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  clearBids()
})
afterEach(() => {
  scrollTo.mockRestore()
  vi.restoreAllMocks()
  vi.useRealTimers()
  clearDemoData()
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

  it('summarizes a live auction with the Buy Now price when there is one', () => {
    const vehicle = pick((v) => v.buy_now_price !== null && v.current_bid !== null && hasBidRoom(v))
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    const summary = screen.getByRole('region', { name: 'Auction' })

    expect(summary).toHaveTextContent('Current bid')
    expect(summary).toHaveTextContent(formatCAD(vehicle.current_bid!))
    expect(summary).toHaveTextContent(`${vehicle.bid_count} ${vehicle.bid_count === 1 ? 'bid' : 'bids'}`)
    expect(summary).toHaveTextContent(`Buy Now ${formatCAD(vehicle.buy_now_price!)}`)
    expect(within(summary).getByText(/^Live · Ends in/)).toBeInTheDocument()
    expect(within(summary).getByText(/^(Reserve met|Reserve not met|No reserve)$/)).toBeInTheDocument()
    const min = minNextBid(vehicle)
    expect(summary).toHaveTextContent(`Minimum bid${formatCAD(min)}`)
    expect(summary).toHaveTextContent(`Bid increment${formatCAD(incrementFor(min))}`)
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
    liveFor(vehicle)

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
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to inventory' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(document.title).toBe('Page not found · The Block')
  })
})

describe('Bid panel', () => {
  const panel = () => screen.getByRole('region', { name: 'Auction' })
  const bidCount = (n: number) => `${n} ${n === 1 ? 'bid' : 'bids'}`
  const bidInput = () => screen.getByLabelText('Your bid (CAD)')
  // Live lots with a current bid, room below any Buy Now, and a reserve above every quick bid.
  const withReserveLeft = pick(
    (v) => v.current_bid !== null && v.reserve_price !== null && v.buy_now_price === null && v.reserve_price > quickBids(v)[2],
  )
  const withBuyNowRoom = pick((v) => v.buy_now_price !== null && v.current_bid === null && hasBidRoom(v))

  it('places a quick bid through the confirm step and updates the panel at once', async () => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    const amount = quickBids(vehicle)[1]
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(panel()).toHaveTextContent(`Current bid${formatCAD(vehicle.current_bid!)}`)
    expect(screen.queryByText("You're the high bidder")).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your bids' })).not.toBeInTheDocument()

    const trigger = screen.getByRole('button', { name: `Bid ${formatCAD(amount)}` })
    await user.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Confirm your bid' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription(
      `Place bid of ${formatCAD(amount)} CAD on ${vehicleName(vehicle)}, Lot ${vehicle.lot}?`,
    )
    expect(dialog).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(panel()).toHaveTextContent(`Current bid${formatCAD(amount)}`)
    expect(panel()).toHaveTextContent(bidCount(vehicle.bid_count + 1))
    expect(screen.getByText("You're the high bidder")).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(`Bid placed: ${formatCAD(amount)}`)
    expect(within(panel()).getByText('Reserve not met')).toBeInTheDocument()

    const stored = getAllBids()
    expect(stored).toEqual([{ vehicleId: vehicle.id, amount, placedAt: expect.any(String), kind: 'bid' }])
    const history = screen.getByRole('heading', { name: 'Your bids' }).parentElement!
    expect(within(history).getAllByRole('listitem')).toHaveLength(1)
    expect(within(history).getByRole('listitem')).toHaveTextContent(
      `${formatCAD(amount)}${formatDateTime(stored[0].placedAt)}`,
    )
    // The next minimum moves up from the new bid.
    const next = minNextBid({ ...vehicle, current_bid: amount })
    expect(panel()).toHaveTextContent(`Minimum bid${formatCAD(next)}`)
    expect(screen.getAllByRole('button', { name: /^Bid / })[0]).toHaveAccessibleName(`Bid ${formatCAD(next)}`)
  })

  it('lists the history newest first, labelling a Buy Now record', () => {
    const vehicle = withBuyNowRoom
    liveFor(vehicle)
    addBid({ vehicleId: vehicle.id, amount: vehicle.starting_bid, placedAt: '2026-12-08T15:00:00.000Z' })
    addBid({ vehicleId: vehicle.id, amount: vehicle.buy_now_price!, placedAt: '2026-12-08T16:00:00.000Z', kind: 'buy_now' })
    renderDetail(`/vehicles/${vehicle.id}`)

    const rows = within(screen.getByRole('heading', { name: 'Your bids' }).parentElement!).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual([
      `${formatCAD(vehicle.buy_now_price!)}Buy Now${formatDateTime('2026-12-08T16:00:00.000Z')}`,
      `${formatCAD(vehicle.starting_bid)}${formatDateTime('2026-12-08T15:00:00.000Z')}`,
    ])
  })

  it.each([
    ['Cancel', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('saves nothing when the dialog is closed with %s, and returns focus to the trigger', async (_, close) => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    const trigger = screen.getAllByRole('button', { name: /^Bid / })[0]
    await user.click(trigger)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await close(user)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(getAllBids()).toEqual([])
    expect(panel()).toHaveTextContent(bidCount(vehicle.bid_count))
    expect(screen.queryByText("You're the high bidder")).not.toBeInTheDocument()
  })

  it('keeps Tab inside the open dialog', async () => {
    const user = userEvent.setup()
    liveFor(withReserveLeft)
    renderDetail(`/vehicles/${withReserveLeft.id}`)
    await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])
    const dialog = screen.getByRole('dialog')

    await user.tab()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.tab()
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toHaveFocus()
    await user.tab()
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toHaveFocus()
  })

  it('shows an inline error for unreadable input, opens no dialog, and clears the error on edit', async () => {
    const user = userEvent.setup()
    liveFor(withReserveLeft)
    renderDetail(`/vehicles/${withReserveLeft.id}`)

    expect(bidInput()).toHaveAttribute('inputmode', 'numeric')
    await user.type(bidInput(), 'abc')
    await user.click(screen.getByRole('button', { name: 'Place bid' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(bidInput()).toHaveAttribute('aria-invalid', 'true')
    expect(bidInput()).toHaveAccessibleDescription('Enter a bid amount in dollars.')

    await user.type(bidInput(), '1')
    expect(bidInput()).toHaveAttribute('aria-invalid', 'false')
    expect(bidInput()).not.toHaveAccessibleDescription()
    expect(screen.queryByText('Enter a bid amount in dollars.')).not.toBeInTheDocument()
  })

  it('explains below-minimum, at-or-above-Buy-Now and cents errors inline', async () => {
    const user = userEvent.setup()
    const vehicle = withBuyNowRoom
    const min = minNextBid(vehicle)
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    const submit = async (text: string) => {
      await user.clear(bidInput())
      await user.type(bidInput(), text)
      await user.click(screen.getByRole('button', { name: 'Place bid' }))
    }

    await submit(String(min - 1))
    expect(bidInput()).toHaveAccessibleDescription(`The minimum bid is ${formatCAD(min)}.`)
    await submit(formatCAD(vehicle.buy_now_price!))
    expect(bidInput()).toHaveAccessibleDescription(
      `That's at or above the Buy Now price of ${formatCAD(vehicle.buy_now_price!)} - use Buy Now instead.`,
    )
    await submit(`${min}.50`)
    expect(bidInput()).toHaveAccessibleDescription('Bids must be a whole-dollar amount, with no cents.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getAllBids()).toEqual([])
  })

  it('accepts a typed amount with $ and commas, confirms it and clears the input', async () => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    const amount = minNextBid(vehicle) + 1
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    await user.type(bidInput(), `${formatCAD(amount)}{Enter}`)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAccessibleDescription(
      `Place bid of ${formatCAD(amount)} CAD on ${vehicleName(vehicle)}, Lot ${vehicle.lot}?`,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    expect(bidInput()).toHaveValue('')
    expect(getAllBids().map((bid) => bid.amount)).toEqual([amount])
    expect(panel()).toHaveTextContent(`Current bid${formatCAD(amount)}`)
  })

  it('rejects the bid on Confirm when the auction ends while the dialog is open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle, 5_000)
    renderDetail(`/vehicles/${vehicle.id}`)

    await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])
    act(() => {
      vi.advanceTimersByTime(6_000)
    })
    expect(within(panel()).getByText('Ended')).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Bidding is only open while the auction is live.')
    expect(getAllBids()).toEqual([])
    expect(panel()).toHaveTextContent(bidCount(vehicle.bid_count))
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
  })

  it('shows an error and changes nothing when the bid cannot be saved', async () => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    await user.type(bidInput(), String(minNextBid(vehicle)))
    await user.click(screen.getByRole('button', { name: 'Place bid' }))

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Couldn't save your bid. Your browser storage may be full or unavailable.",
    )
    expect(getAllBids()).toEqual([])
    expect(panel()).toHaveTextContent(`Current bid${formatCAD(vehicle.current_bid!)}`)
    expect(panel()).toHaveTextContent(bidCount(vehicle.bid_count))
    expect(screen.queryByText("You're the high bidder")).not.toBeInTheDocument()
    expect(bidInput()).toHaveValue(String(minNextBid(vehicle)))
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('offers only Buy Now on lot D-0042, and buying it closes the auction for the buyer', async () => {
    const user = userEvent.setup()
    const vehicle = vehicles.find((v) => v.id === LOT_D0042)!
    expect(vehicle).toMatchObject({ lot: 'D-0042', current_bid: 32_500, buy_now_price: 33_000 })
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(screen.queryByRole('button', { name: /^Bid / })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(panel()).toHaveTextContent('Buy Now is the only way to win this vehicle')

    const buyNow = screen.getByRole('button', { name: 'Buy now' })
    await user.click(buyNow)
    const dialog = screen.getByRole('dialog', { name: 'Confirm Buy Now' })
    expect(dialog).toHaveAccessibleDescription(
      `Buy ${vehicleName(vehicle)}, Lot D-0042 now for $33,000 CAD? This ends the auction for you.`,
    )
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))

    // The Buy Now button is gone, so focus falls back to the panel instead of the page body.
    expect(panel()).toHaveFocus()
    expect(within(panel()).getByText('Purchased')).toBeInTheDocument()
    expect(within(screen.getByRole('heading', { level: 1 }).closest('header')!).getByText('Purchased')).toBeInTheDocument()
    expect(screen.queryByText(/Ends in/)).not.toBeInTheDocument()

    expect(screen.getByText('You bought this vehicle for $33,000', { ignore: '[role="status"]' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('You bought this vehicle for $33,000')
    expect(panel()).toHaveTextContent(`Final price$33,000${bidCount(vehicle.bid_count + 1)}`)
    expect(screen.queryByRole('button', { name: 'Buy now' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(getAllBids()).toEqual([
      { vehicleId: vehicle.id, amount: 33_000, placedAt: expect.any(String), kind: 'buy_now' },
    ])
  })

  it('shows the final price and no form or Buy Now once ended (lot D-0042 under the default anchor)', () => {
    const vehicle = vehicles.find((v) => v.id === LOT_D0042)!
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(within(panel()).getByText('Ended')).toBeInTheDocument()
    expect(panel()).toHaveTextContent('Final price$32,500')
    expect(panel()).not.toHaveTextContent('Buy Now')
    expect(screen.queryByRole('button', { name: 'Buy now' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Quick bids' })).not.toBeInTheDocument()
  })

  it('says when bidding opens on an upcoming lot and shows no form', () => {
    const vehicle = withBuyNowRoom
    startsIn(vehicle, 2 * HOUR_MS)
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(panel()).toHaveTextContent(/Bidding opens in (2h 0m|1h 59m)/)
    expect(panel()).toHaveTextContent(`Buy Now ${formatCAD(vehicle.buy_now_price!)} · available once bidding opens`)
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buy now' })).not.toBeInTheDocument()
  })

  it('tells the buyer they won once an auction they lead ends with no reserve', () => {
    const vehicle = pick((v) => v.reserve_price === null && v.buy_now_price === null)
    addBid({ vehicleId: vehicle.id, amount: minNextBid(vehicle), placedAt: '2026-12-08T15:00:00.000Z' })
    endedAgo(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(screen.getByText('You won this auction')).toBeInTheDocument()
    expect(within(panel()).getByText('No reserve')).toBeInTheDocument()
  })

  it('tells the buyer when an auction they lead ends below the reserve', () => {
    const vehicle = withReserveLeft
    addBid({ vehicleId: vehicle.id, amount: minNextBid(vehicle), placedAt: '2026-12-08T15:00:00.000Z' })
    endedAgo(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(screen.getByText('Auction ended. Reserve not met; the seller may contact you')).toBeInTheDocument()
  })

  it('never puts the reserve amount in the panel, its attributes or the confirm dialog', async () => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])

    const html = panel().outerHTML
    expect(html).not.toContain(formatCAD(vehicle.reserve_price!))
    expect(html).not.toContain(String(vehicle.reserve_price))
  })

  it('marks the card "Your bid" in the inventory after a bid', async () => {
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle)
    render(
      <MemoryRouter initialEntries={[`/?q=${vehicle.lot}`]} useTransitions={false}>
        <AuctionClockProvider>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
            <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          </Routes>
        </AuctionClockProvider>
      </MemoryRouter>,
    )
    expect(within(screen.getByRole('article')).queryByText('Your bid')).not.toBeInTheDocument()

    await user.click(within(screen.getByRole('article')).getByRole('link'))
    await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await user.click(screen.getByRole('link', { name: 'Back to results' }))

    expect(within(screen.getByRole('article')).getByText('Your bid')).toBeInTheDocument()
  })

  it('moves focus to the panel when a bid uses up the bid room and removes the form', async () => {
    const user = userEvent.setup()
    const vehicle = pick(
      (v) => v.buy_now_price !== null && hasBidRoom(v) && v.buy_now_price - 1 <= 3 * minNextBid(v),
    )
    const amount = vehicle.buy_now_price! - 1
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    await user.type(bidInput(), `${amount}{Enter}`)
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(getAllBids().map((bid) => bid.amount)).toEqual([amount])
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(panel()).toHaveFocus()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('refuses on Confirm just after the end, before the clock has ticked', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const user = userEvent.setup()
    const vehicle = withReserveLeft
    liveFor(vehicle, 5_000)
    renderDetail(`/vehicles/${vehicle.id}`)

    await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])
    // Moves Date only; no interval fires, so the panel still shows the auction as live.
    vi.setSystemTime(Date.now() + 5_500)
    expect(within(panel()).getByText(/^Live · Ends in/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Bidding is only open while the auction is live.')
    expect(getAllBids()).toEqual([])
  })

  it('refuses Buy Now on Confirm when the auction ends while the dialog is open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    const user = userEvent.setup()
    const vehicle = withBuyNowRoom
    liveFor(vehicle, 5_000)
    renderDetail(`/vehicles/${vehicle.id}`)

    await user.click(screen.getByRole('button', { name: 'Buy now' }))
    act(() => {
      vi.advanceTimersByTime(6_000)
    })
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Buy Now is no longer available for this vehicle.')
    expect(getAllBids()).toEqual([])
    expect(screen.queryByText(/You bought this vehicle/)).not.toBeInTheDocument()
    expect(panel()).toHaveFocus()
  })

  it('hides the form and quick bids after Buy Now on a lot that still had bid room', async () => {
    const user = userEvent.setup()
    const vehicle = withBuyNowRoom
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)
    expect(bidInput()).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Quick bids' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Buy now' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(screen.getByText(`You bought this vehicle for ${formatCAD(vehicle.buy_now_price!)}`, { ignore: '[role="status"]' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Your bid (CAD)')).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Quick bids' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buy now' })).not.toBeInTheDocument()
  })

  describe('changes from another tab, seen on Confirm', () => {
    it('refuses a bid when the vehicle was bought in another tab, and shows the purchase', async () => {
      const user = userEvent.setup()
      const vehicle = withBuyNowRoom
      liveFor(vehicle)
      renderDetail(`/vehicles/${vehicle.id}`)
      await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])

      const other = { vehicleId: vehicle.id, amount: vehicle.buy_now_price!, placedAt: new Date().toISOString(), kind: 'buy_now' as const }
      addBid(other)
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      expect(screen.getByRole('alert')).toHaveTextContent('You bought this vehicle with Buy Now, so bidding is closed.')
      expect(getAllBids()).toEqual([other])
      expect(screen.getByText(`You bought this vehicle for ${formatCAD(vehicle.buy_now_price!)}`)).toBeInTheDocument()
    })

    it('refuses Buy Now when the vehicle was already bought in another tab', async () => {
      const user = userEvent.setup()
      const vehicle = withBuyNowRoom
      liveFor(vehicle)
      renderDetail(`/vehicles/${vehicle.id}`)
      await user.click(screen.getByRole('button', { name: 'Buy now' }))

      addBid({ vehicleId: vehicle.id, amount: vehicle.buy_now_price!, placedAt: new Date().toISOString(), kind: 'buy_now' })
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      expect(screen.getByRole('alert')).toHaveTextContent('You already bought this vehicle.')
      expect(getAllBids()).toHaveLength(1)
    })

    it('refuses a bid that another tab has already topped, and shows the new minimum', async () => {
      const user = userEvent.setup()
      const vehicle = withReserveLeft
      const [first, , third] = quickBids(vehicle)
      liveFor(vehicle)
      renderDetail(`/vehicles/${vehicle.id}`)
      await user.click(screen.getByRole('button', { name: `Bid ${formatCAD(first)}` }))

      addBid({ vehicleId: vehicle.id, amount: third, placedAt: new Date().toISOString() })
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      const next = minNextBid({ ...vehicle, current_bid: third })
      expect(screen.getByRole('alert')).toHaveTextContent(`The minimum bid is ${formatCAD(next)}.`)
      expect(getAllBids().map((bid) => bid.amount)).toEqual([third])
      expect(panel()).toHaveTextContent(`Current bid${formatCAD(third)}`)
    })

    it('refuses when another tab reset the auction times', async () => {
      const user = userEvent.setup()
      const vehicle = withReserveLeft
      liveFor(vehicle)
      renderDetail(`/vehicles/${vehicle.id}`)
      await user.click(screen.getAllByRole('button', { name: /^Bid / })[0])

      const anchor = getAnchor()!
      setAnchor({ offsetMs: anchor.offsetMs + HOUR_MS, createdAt: Date.now() })
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Auction times were reset in another tab. Reload the page to continue.',
      )
      expect(getAllBids()).toEqual([])
    })
  })

  it('drops a stored record with an unreadable date and still renders the page', () => {
    const vehicle = withReserveLeft
    liveFor(vehicle)
    localStorage.setItem(
      `${KEY_PREFIX}bids`,
      JSON.stringify([{ vehicleId: vehicle.id, amount: minNextBid(vehicle), placedAt: 'not a date' }]),
    )
    renderDetail(`/vehicles/${vehicle.id}`)

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your bids' })).not.toBeInTheDocument()
    expect(panel()).toHaveTextContent(bidCount(vehicle.bid_count))
  })

  it('notes that bids last only for the session when storage is not persistent', () => {
    liveFor(withReserveLeft)
    getDefaultStore()
    renderDetail(`/vehicles/${withReserveLeft.id}`)
    expect(screen.queryByText('Bids are saved for this session only.')).not.toBeInTheDocument()
    cleanup()

    // isPersistent compares the default store with window.localStorage; a different object means fallback.
    vi.spyOn(window, 'localStorage', 'get').mockReturnValue(createMemoryStore() as Storage)
    renderDetail(`/vehicles/${withReserveLeft.id}`)
    expect(screen.getByText('Bids are saved for this session only.')).toBeInTheDocument()
  })

  it('marks the card "Purchased" in the inventory after Buy Now', () => {
    const vehicle = withBuyNowRoom
    liveFor(vehicle)
    addBid({ vehicleId: vehicle.id, amount: vehicle.buy_now_price!, placedAt: new Date().toISOString(), kind: 'buy_now' })
    render(
      <MemoryRouter initialEntries={[`/?q=${vehicle.lot}`]} useTransitions={false}>
        <AuctionClockProvider>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
          </Routes>
        </AuctionClockProvider>
      </MemoryRouter>,
    )
    const card = screen.getByRole('article')
    expect(within(card).getByText('Purchased')).toBeInTheDocument()
    expect(within(card).queryByText('Your bid')).not.toBeInTheDocument()
    expect(card).toHaveTextContent(`Final price${formatCAD(vehicle.buy_now_price!)}`)
  })
})

describe('Mobile bid bar', () => {
  const bar = (button: HTMLElement) => button.closest('.mobile-bid-bar')!
  const withBids = pick((v) => v.current_bid !== null && hasBidRoom(v))

  it('shows the current bid on a live lot and jumps to the bid panel', async () => {
    const user = userEvent.setup()
    liveFor(withBids)
    renderDetail(`/vehicles/${withBids.id}`)

    const button = screen.getByRole('button', { name: 'Place a bid' })
    expect(bar(button)).toHaveTextContent(`Current bid${formatCAD(withBids.current_bid!)}`)

    await user.click(button)
    expect(screen.getByRole('region', { name: 'Auction' })).toHaveFocus()
  })

  it('offers "View auction" on a live lot whose bids have reached Buy Now', async () => {
    const user = userEvent.setup()
    const vehicle = vehicles.find((v) => v.id === LOT_D0042)!
    expect(hasBidRoom(vehicle)).toBe(false)
    liveFor(vehicle)
    renderDetail(`/vehicles/${vehicle.id}`)

    const button = screen.getByRole('button', { name: 'View auction' })
    expect(screen.queryByRole('button', { name: 'Place a bid' })).not.toBeInTheDocument()
    expect(bar(button)).toHaveTextContent(`Current bid${formatCAD(vehicle.current_bid!)}`)

    await user.click(button)
    expect(screen.getByRole('region', { name: 'Auction' })).toHaveFocus()
  })

  it('shows when an upcoming lot starts, with a button to view the auction', async () => {
    const user = userEvent.setup()
    const vehicle = vehicles[0]
    startsIn(vehicle, 3 * HOUR_MS)
    renderDetail(`/vehicles/${vehicle.id}`)

    const button = screen.getByRole('button', { name: 'View auction' })
    expect(bar(button)).toHaveTextContent(/^Starts in 2h 59m|^Starts in 3h 0m/)
    expect(bar(button)).toHaveTextContent(formatCAD(shownPrice(vehicle)))
    expect(screen.queryByRole('button', { name: 'Place a bid' })).not.toBeInTheDocument()

    await user.click(button)
    expect(screen.getByRole('region', { name: 'Auction' })).toHaveFocus()
  })

  it('is not shown once the auction has ended', () => {
    endedAgo(withBids)
    renderDetail(`/vehicles/${withBids.id}`)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(document.querySelector('.mobile-bid-bar')).toBeNull()
  })

  it('is not shown after the buyer bought the vehicle', () => {
    const vehicle = pick((v) => v.buy_now_price !== null && hasBidRoom(v))
    liveFor(vehicle)
    addBid({ vehicleId: vehicle.id, amount: vehicle.buy_now_price!, placedAt: new Date().toISOString(), kind: 'buy_now' })
    renderDetail(`/vehicles/${vehicle.id}`)
    expect(screen.getByText('Purchased', { selector: 'header *' })).toBeInTheDocument()
    expect(document.querySelector('.mobile-bid-bar')).toBeNull()
  })

  it('slides away while the bid panel is on screen', () => {
    let report: (entries: Array<Pick<IntersectionObserverEntry, 'isIntersecting'>>) => void = () => {}
    const observed: Element[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof report) {
          report = callback
        }
        observe(element: Element) {
          observed.push(element)
        }
        disconnect() {}
      },
    )
    try {
      liveFor(withBids)
      renderDetail(`/vehicles/${withBids.id}`)
      const barElement = bar(screen.getByRole('button', { name: 'Place a bid', hidden: true }))
      expect(observed).toEqual([screen.getByRole('region', { name: 'Auction' })])
      // Hidden, without the slide, until the observer first reports.
      expect(barElement).toHaveClass('mobile-bid-bar--hidden', 'mobile-bid-bar--unmeasured')

      act(() => report([{ isIntersecting: false }]))
      expect(barElement).not.toHaveClass('mobile-bid-bar--hidden')
      expect(barElement).not.toHaveClass('mobile-bid-bar--unmeasured')

      act(() => report([{ isIntersecting: true }]))
      expect(barElement).toHaveClass('mobile-bid-bar--hidden')

      // Several queued entries: the last one is the panel's current state.
      act(() => report([{ isIntersecting: true }, { isIntersecting: false }]))
      expect(barElement).not.toHaveClass('mobile-bid-bar--hidden')
      act(() => report([{ isIntersecting: false }, { isIntersecting: true }]))
      expect(barElement).toHaveClass('mobile-bid-bar--hidden')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has one h1 and a main landmark the skip link can target', () => {
    renderDetail(`/vehicles/${vehicles[0].id}`)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })
})
