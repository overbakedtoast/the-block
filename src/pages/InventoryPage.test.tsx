import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { vehicles } from '../data/vehicles'
import { AuctionClockProvider } from '../hooks/useAuctionClock'
import { HOUR_MS, computeOffsetMs, getAuctionTiming } from '../lib/auctionTime'
import { formatCAD, vehicleName } from '../lib/format'
import { clearDemoData, getAnchor, getFiltersHidden, setAnchor, setFiltersHidden } from '../lib/storage'
import InventoryPage from './InventoryPage'
import VehicleDetailPage from './VehicleDetailPage'

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.search}</output>
}

function BackButton() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Go back
    </button>
  )
}

// useTransitions={false} matches the app's BrowserRouter, so URL updates apply synchronously.
function renderInventory(initialEntries = ['/'], initialIndex = initialEntries.length - 1) {
  return render(
    <MemoryRouter initialEntries={initialEntries} initialIndex={initialIndex} useTransitions={false}>
      <AuctionClockProvider>
        <Routes>
          <Route path="/start" element={<p>Start page</p>} />
          <Route
            path="/"
            element={
              <>
                <InventoryPage />
                <LocationProbe />
                <BackButton />
              </>
            }
          />
        </Routes>
      </AuctionClockProvider>
    </MemoryRouter>,
  )
}

/** Live lots under the stored time anchor right now; call after rendering, which creates the anchor. */
function liveCount() {
  const { offsetMs } = getAnchor()!
  const now = Date.now()
  return vehicles.filter((v) => getAuctionTiming(v, offsetMs, now).status === 'live').length
}

const searchable = (v: (typeof vehicles)[number]) =>
  [v.make, v.model, v.trim, v.vin, v.lot, v.selling_dealership, v.city].join(' ').toLowerCase()

afterEach(() => {
  setFiltersHidden(false)
})

describe('InventoryPage', () => {
  it('narrows the results as the buyer types and mirrors the search in the URL', async () => {
    const user = userEvent.setup()
    renderInventory(['/?status=all'])
    expect(screen.getByText('200 vehicles')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Search vehicles'), 'ford')

    const expected = vehicles.filter((v) => searchable(v).includes('ford')).length
    expect(expected).toBeLessThan(200)
    expect(screen.getByText(`${expected} vehicles`)).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(Math.min(expected, 24))
    expect(screen.getByTestId('location')).toHaveTextContent('?q=ford')
  })

  it('shows the empty state for a query with no matches, and Clear filters goes back to Live', async () => {
    const user = userEvent.setup()
    renderInventory(['/?q=zzzz-no-match&body=SUV'])

    expect(screen.getByText('0 vehicles')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No vehicles match your search' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(screen.getByText(`${liveCount()} vehicles`)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Live' })).toBeChecked()
    expect(screen.getByLabelText('Search vehicles')).toHaveValue('')
    expect(screen.getByTestId('location')).toHaveTextContent(/^$/)
  })

  it('offers no "Search all auctions" when nothing matches in any status', () => {
    renderInventory(['/?q=zzzz-no-match'])
    expect(screen.getByRole('heading', { name: 'No vehicles match your search' })).toBeInTheDocument()
    expect(screen.getByText('Try different keywords or remove some filters.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Search all auctions' })).not.toBeInTheDocument()
  })

  it('says when the Live default hides a match, and "Search all auctions" keeps the search', async () => {
    const user = userEvent.setup()
    // Lot A-0002 ended 50.5 hours before any anchor is created, so it is never live.
    const ended = vehicles.find((v) => v.lot === 'A-0002')!
    expect(ended.vin).toBe('D9V7RWMW31KR4Z96R')
    renderInventory([`/?q=${ended.vin}&sort=km`])

    expect(screen.getByText('0 vehicles')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No live auctions match your search' })).toBeInTheDocument()
    expect(screen.getByText('1 vehicle matches in an upcoming or ended auction.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Search all auctions' }))

    expect(screen.getByTestId('location').textContent).toBe(`?q=${ended.vin}&status=all&sort=km`)
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByLabelText('Search vehicles')).toHaveValue(ended.vin)
    expect(screen.getByText('1 vehicle').parentElement).toHaveFocus()
  })

  it('says no auctions are live when none are, without a Clear filters that would change nothing', () => {
    const previous = getAnchor()
    const now = Date.now()
    // Every auction ended long before this anchor.
    setAnchor({ offsetMs: computeOffsetMs(vehicles, now) - 200 * HOUR_MS, createdAt: now })
    try {
      renderInventory()
      expect(screen.getByRole('heading', { name: 'No live auctions right now' })).toBeInTheDocument()
      expect(screen.getByText('200 vehicles are in upcoming or ended auctions.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Search all auctions' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    } finally {
      cleanup()
      if (previous) setAnchor(previous)
      else clearDemoData()
    }
  })

  it("keeps the sort when the empty state's Clear filters resets everything else", async () => {
    const user = userEvent.setup()
    renderInventory(['/?sort=km&body=SUV&q=zzzz'])
    expect(screen.getByText('0 vehicles')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(screen.getByTestId('location').textContent).toBe('?sort=km')
  })

  it("keeps the search when the panel's Clear all resets the panel filters", async () => {
    const user = userEvent.setup()
    renderInventory(['/?q=ford&body=SUV'])

    await user.click(screen.getByRole('button', { name: 'Clear all' }))

    expect(screen.getByTestId('location').textContent).toBe('?q=ford')
    expect(screen.getByLabelText('Search vehicles')).toHaveValue('ford')
  })

  it('mirrors a ticked body style and a new sort in the URL', async () => {
    const user = userEvent.setup()
    renderInventory(['/?status=all'])

    await user.click(screen.getByRole('button', { name: 'Body style' }))
    await user.click(screen.getByRole('checkbox', { name: 'SUV' }))
    expect(screen.getByTestId('location').textContent).toBe('?body=SUV&status=all')
    const suvs = vehicles.filter((v) => v.body_style === 'SUV').length
    expect(screen.getByText(`${suvs} vehicles`)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Sort by'), 'km')
    expect(screen.getByTestId('location').textContent).toBe('?body=SUV&status=all&sort=km')
  })

  it('flips aria-expanded on the Filters toggle', async () => {
    const user = userEvent.setup()
    renderInventory()
    const toggle = screen.getByRole('button', { name: /^Filters/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows the active filter count on the Filters toggle', async () => {
    const user = userEvent.setup()
    renderInventory(['/?body=SUV&body=truck&buyNow=1'])
    expect(screen.getByRole('button', { name: 'Filters (3)' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  })

  it('closes the filter panel from "Show N results" and moves focus to the result count', async () => {
    const user = userEvent.setup()
    renderInventory(['/?status=all'])
    const toggle = screen.getByRole('button', { name: /^Filters/ })
    await user.click(toggle)
    const panel = screen.getByRole('complementary', { name: 'Filters' })
    expect(panel).toHaveClass('inventory__filters--open')
    expect(within(panel).getByRole('button', { name: 'Show 200 results' })).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: 'Body style' }))
    await user.click(within(panel).getByRole('checkbox', { name: 'SUV' }))
    const suvs = vehicles.filter((v) => v.body_style === 'SUV').length
    const show = within(panel).getByRole('button', { name: `Show ${suvs} results` })
    // Record the panel's state at the moment focus lands: it must already be closed.
    const count = screen.getByText(`${suvs} vehicles`).parentElement!
    let openWhenFocused: boolean | null = null
    count.addEventListener('focus', () => {
      openWhenFocused = panel.classList.contains('inventory__filters--open')
    })

    await user.click(show)
    expect(openWhenFocused).toBe(false)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(panel).not.toHaveClass('inventory__filters--open')
    expect(screen.getByText(`${suvs} vehicles`).parentElement).toHaveFocus()
  })

  it('says "result" for a single match', async () => {
    const user = userEvent.setup()
    renderInventory([`/?q=${vehicles[0].vin}&status=all`])
    await user.click(screen.getByRole('button', { name: /^Filters/ }))
    expect(screen.getByRole('button', { name: 'Show 1 result' })).toBeInTheDocument()
    expect(screen.getByText('1 vehicle')).toHaveAttribute('aria-live', 'polite')
  })

  it('sets the document title and restores it on leaving', () => {
    document.title = 'Before'
    const { unmount } = renderInventory()
    expect(document.title).toBe('Inventory · The Block')
    unmount()
    expect(document.title).toBe('Before')
  })

  it('has one h1 and a main landmark the skip link can target', () => {
    renderInventory()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1')
  })

  it('gives card photos an empty alt, since the title link names the vehicle', () => {
    renderInventory()
    const card = screen.getAllByRole('article')[0]
    expect(within(card).queryByRole('img')).not.toBeInTheDocument()
    expect(card.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('opens and closes a filter group from its header', async () => {
    const user = userEvent.setup()
    renderInventory()
    const make = screen.getByRole('button', { name: 'Make' })
    expect(make).toHaveAttribute('aria-expanded', 'false')
    const body = document.getElementById(make.getAttribute('aria-controls')!)!
    expect(body).not.toBeVisible()
    expect(screen.queryByRole('checkbox', { name: 'Toyota' })).not.toBeInTheDocument()

    await user.click(make)
    expect(make).toHaveAttribute('aria-expanded', 'true')
    expect(body).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Toyota' })).toBeInTheDocument()

    await user.click(make)
    expect(make).toHaveAttribute('aria-expanded', 'false')
    expect(body).not.toBeVisible()
  })

  it('opens Auction status and Price by default and keeps the rest collapsed', () => {
    renderInventory()
    const expanded = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-expanded')
    expect(expanded('Auction status')).toBe('true')
    expect(expanded('Price')).toBe('true')
    for (const name of ['Minimum condition grade', 'Buy Now', 'Body style', 'Title status', 'Make', 'Province']) {
      expect(expanded(name)).toBe('false')
    }
  })

  it('opens a group with an active filter from the URL and shows its count', () => {
    renderInventory(['/?make=Toyota&make=Honda&minGrade=4'])
    const make = screen.getByRole('button', { name: 'Make (2)' })
    expect(make).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('checkbox', { name: 'Toyota' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Minimum condition grade (1)' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Province' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('hides the desktop sidebar, flips aria-expanded and remembers the choice', async () => {
    const user = userEvent.setup()
    const { unmount } = renderInventory(['/?body=SUV'])
    const panel = screen.getByRole('complementary', { name: 'Filters' })
    const hide = screen.getByRole('button', { name: 'Hide filters' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    expect(hide).toHaveAttribute('aria-controls', 'inventory-filters')
    expect(panel).not.toHaveClass('inventory__filters--hidden-desktop')

    await user.click(hide)
    expect(panel).toHaveClass('inventory__filters--hidden-desktop')
    expect(hide).toHaveAccessibleName('Show filters (1)')
    expect(hide).toHaveAttribute('aria-expanded', 'false')
    expect(getFiltersHidden()).toBe(true)

    unmount()
    renderInventory()
    expect(screen.getByRole('button', { name: 'Show filters' })).toHaveAttribute('aria-expanded', 'false')

    await user.click(screen.getByRole('button', { name: 'Show filters' }))
    expect(screen.getByRole('complementary', { name: 'Filters' })).not.toHaveClass('inventory__filters--hidden-desktop')
    expect(getFiltersHidden()).toBe(false)
  })

  it('replaces the history entry while typing, so Back leaves the inventory', async () => {
    const user = userEvent.setup()
    renderInventory(['/start', '/'], 1)

    await user.type(screen.getByLabelText('Search vehicles'), 'ford')
    expect(screen.getByTestId('location')).toHaveTextContent('?q=ford')

    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.getByText('Start page')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search vehicles')).not.toBeInTheDocument()
  })

  it('opens on live lots only, with Live ticked, a clean URL and no filter count', () => {
    renderInventory()
    const live = liveCount()
    expect(live).toBeGreaterThan(24)
    expect(live).toBeLessThan(200)
    expect(screen.getByText(`${live} vehicles`)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Live' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Upcoming' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Ended' })).not.toBeChecked()
    for (const card of screen.getAllByRole('article')) expect(card).toHaveTextContent(/Live · Ends in/)
    expect(screen.getByTestId('location').textContent).toBe('')
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Auction status' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument()
  })

  it('shows every status when Live is unticked, with status=all in the URL', async () => {
    const user = userEvent.setup()
    renderInventory()

    await user.click(screen.getByRole('checkbox', { name: 'Live' }))

    expect(screen.getByTestId('location').textContent).toBe('?status=all')
    expect(screen.getByText('200 vehicles')).toBeInTheDocument()
    for (const name of ['Live', 'Upcoming', 'Ended']) expect(screen.getByRole('checkbox', { name })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Auction status (1)' })).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Live' }))
    expect(screen.getByTestId('location').textContent).toBe('')
  })

  it('adds a ticked status to Live and counts each status', async () => {
    const user = userEvent.setup()
    renderInventory()

    await user.click(screen.getByRole('checkbox', { name: 'Upcoming' }))

    expect(screen.getByTestId('location').textContent).toBe('?status=live&status=upcoming')
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Auction status (2)' })).toBeInTheDocument()
  })

  it('Clear all goes back to Live and a clean URL', async () => {
    const user = userEvent.setup()
    renderInventory(['/?status=all&body=SUV'])

    await user.click(screen.getByRole('button', { name: 'Clear all' }))

    expect(screen.getByTestId('location').textContent).toBe('')
    expect(screen.getByRole('checkbox', { name: 'Live' })).toBeChecked()
    expect(screen.getByText(`${liveCount()} vehicles`)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  })

  it('links each card to its detail page and never shows a reserve amount', () => {
    // Every page of 48, so all 200 cards are checked.
    const cards: HTMLElement[] = []
    for (let page = 1; page <= 5; page++) {
      const { unmount } = renderInventory([`/?status=all&perPage=48&page=${page}`])
      cards.push(...screen.getAllByRole('article'))
      unmount()
    }
    expect(cards).toHaveLength(200)
    expect(new Set(cards.map((card) => within(card).getByRole('link').getAttribute('href'))).size).toBe(200)

    let checked = 0
    for (const card of cards) {
      const link = within(card).getByRole('link')
      const href = link.getAttribute('href') ?? ''
      expect(href).toMatch(/^\/vehicles\/[^/?#]+$/)
      const vehicle = vehicles.find((v) => href === `/vehicles/${v.id}`)!
      expect(vehicle).toBeDefined()
      expect(link).toHaveTextContent(vehicleName(vehicle))
      // A reserve equal to the card's own displayed price cannot be told apart from it, so skip those.
      const shown = vehicle.current_bid ?? vehicle.starting_bid
      if (vehicle.reserve_price === null || vehicle.reserve_price === shown) continue
      expect(card).not.toHaveTextContent(formatCAD(vehicle.reserve_price))
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })
})

describe('InventoryPage pagination', () => {
  const cardHrefs = () =>
    screen.getAllByRole('article').map((card) => within(card).getByRole('link').getAttribute('href'))
  const pagination = () => screen.queryByRole('navigation', { name: 'Pagination' })

  it('shows 24 cards by default with the range and a pagination nav, over the live lots', () => {
    renderInventory()
    const live = liveCount()
    expect(live).toBeGreaterThan(24)
    expect(screen.getAllByRole('article')).toHaveLength(24)
    expect(screen.getByText(`Showing 1–24 of ${live}`)).toBeInTheDocument()
    expect(screen.getByText(`${live} vehicles`)).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText(`Showing 1–24 of ${live}`)).not.toHaveAttribute('aria-live')
    const nav = pagination()!
    expect(within(nav).getByRole('button', { name: 'Previous' })).toBeDisabled()
    expect(within(nav).getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByText(`Page 1 of ${Math.ceil(live / 24)}`)).toBeInTheDocument()
  })

  it('pages through all 200 with status=all', () => {
    renderInventory(['/?status=all'])
    expect(screen.getByText('Showing 1–24 of 200')).toBeInTheDocument()
    expect(within(pagination()!).getByText('Page 1 of 9')).toBeInTheDocument()
  })

  it('Next shows cards 25–48, puts page=2 in the URL and moves focus to the top of the results', async () => {
    const user = userEvent.setup()
    renderInventory()
    const live = liveCount()
    expect(live).toBeGreaterThanOrEqual(48)
    const first = cardHrefs()

    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(screen.getByTestId('location').textContent).toBe('?page=2')
    expect(screen.getByText(`Showing 25–48 of ${live}`)).toBeInTheDocument()
    const second = cardHrefs()
    expect(second).toHaveLength(24)
    expect(second.filter((href) => first.includes(href))).toEqual([])
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(`${live} vehicles`).parentElement).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(screen.getByTestId('location').textContent).toBe('')
    expect(cardHrefs()).toEqual(first)
  })

  it('jumps to a numbered page', async () => {
    const user = userEvent.setup()
    renderInventory(['/?status=all'])
    await user.click(screen.getByRole('button', { name: 'Page 9' }))
    expect(screen.getByTestId('location').textContent).toBe('?status=all&page=9')
    expect(screen.getAllByRole('article')).toHaveLength(8)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('shows 48 per page and goes back to page 1 when the page size changes', async () => {
    const user = userEvent.setup()
    renderInventory(['/?page=3'])
    await user.selectOptions(screen.getByLabelText('Per page'), '48')

    expect(screen.getByTestId('location').textContent).toBe('?perPage=48')
    expect(screen.getAllByRole('article')).toHaveLength(48)
    expect(screen.getByText(`Showing 1–48 of ${liveCount()}`)).toBeInTheDocument()
  })

  it('goes back to page 1, keeping the page size, when a filter, the search or the sort changes', async () => {
    const user = userEvent.setup()
    renderInventory(['/?page=2&perPage=12'])
    await user.click(screen.getByRole('checkbox', { name: 'Ended' }))
    expect(screen.getByTestId('location').textContent).toBe('?status=live&status=ended&perPage=12')
    cleanupAndRender(['/?page=2&perPage=12'])
    await user.selectOptions(screen.getByLabelText('Sort by'), 'km')
    expect(screen.getByTestId('location').textContent).toBe('?sort=km&perPage=12')
    cleanupAndRender(['/?page=2&perPage=12'])
    await user.type(screen.getByLabelText('Search vehicles'), 'f')
    expect(screen.getByTestId('location').textContent).toBe('?q=f&perPage=12')
  })

  it('keeps the page size and resets the page on Clear all and Clear filters', async () => {
    const user = userEvent.setup()
    renderInventory(['/?body=SUV&page=2&perPage=12'])
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByTestId('location').textContent).toBe('?perPage=12')

    cleanupAndRender(['/?q=zzzz&page=2&perPage=48'])
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByTestId('location').textContent).toBe('?perPage=48')
  })

  it('clamps a page past the end to the last page', () => {
    renderInventory(['/?status=all&page=99'])
    expect(screen.getAllByRole('article')).toHaveLength(8)
    expect(screen.getByText('Showing 193–200 of 200')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Page 9' })).toHaveAttribute('aria-current', 'page')
  })

  it('falls back to 24 per page for a page size it does not offer', () => {
    renderInventory(['/?perPage=13'])
    expect(screen.getAllByRole('article')).toHaveLength(24)
    expect(screen.getByLabelText('Per page')).toHaveValue('24')
  })

  it('hides the pagination and the range when every result fits on one page', () => {
    renderInventory([`/?q=${vehicles[0].vin}&status=all`])
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(pagination()).not.toBeInTheDocument()
    expect(screen.queryByText(/^Showing /)).not.toBeInTheDocument()

    cleanupAndRender(['/?perPage=48&body=coupe&status=all'])
    const coupes = vehicles.filter((v) => v.body_style === 'coupe').length
    expect(coupes).toBeLessThanOrEqual(48)
    expect(pagination()).not.toBeInTheDocument()
  })

  it('returns to the same page from a detail page with Back to results', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/?page=2']} useTransitions={false}>
        <AuctionClockProvider>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
            <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          </Routes>
        </AuctionClockProvider>
      </MemoryRouter>,
    )
    const pageTwo = cardHrefs()
    await user.click(within(screen.getAllByRole('article')[0]).getByRole('link'))
    expect(screen.getByRole('link', { name: 'Back to results' })).toHaveAttribute('href', '/?page=2')

    await user.click(screen.getByRole('link', { name: 'Back to results' }))
    expect(screen.getByText(`Showing 25–48 of ${liveCount()}`)).toBeInTheDocument()
    expect(cardHrefs()).toEqual(pageTwo)
    vi.restoreAllMocks()
  })
})

function cleanupAndRender(entries: string[]) {
  cleanup()
  renderInventory(entries)
}
