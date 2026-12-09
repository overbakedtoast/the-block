import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { vehicles } from '../data/vehicles'
import { AuctionClockProvider } from '../hooks/useAuctionClock'
import { formatCAD } from '../lib/format'
import InventoryPage from './InventoryPage'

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

const searchable = (v: (typeof vehicles)[number]) =>
  [v.make, v.model, v.trim, v.vin, v.lot, v.selling_dealership, v.city].join(' ').toLowerCase()

describe('InventoryPage', () => {
  it('narrows the results as the buyer types and mirrors the search in the URL', async () => {
    const user = userEvent.setup()
    renderInventory()
    expect(screen.getByText('200 vehicles')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Search vehicles'), 'ford')

    const expected = vehicles.filter((v) => searchable(v).includes('ford')).length
    expect(expected).toBeLessThan(200)
    expect(screen.getByText(`${expected} vehicles`)).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(expected)
    expect(screen.getByTestId('location')).toHaveTextContent('?q=ford')
  })

  it('shows the empty state for a query with no matches, and Clear filters restores all 200', async () => {
    const user = userEvent.setup()
    renderInventory(['/?q=zzzz-no-match&body=SUV'])

    expect(screen.getByText('0 vehicles')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No vehicles match your search' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear filters' }))

    expect(screen.getByText('200 vehicles')).toBeInTheDocument()
    expect(screen.getByLabelText('Search vehicles')).toHaveValue('')
    expect(screen.getByTestId('location')).toHaveTextContent(/^$/)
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
    renderInventory()

    await user.click(screen.getByRole('checkbox', { name: 'SUV' }))
    expect(screen.getByTestId('location').textContent).toBe('?body=SUV')
    const suvs = vehicles.filter((v) => v.body_style === 'SUV').length
    expect(screen.getByText(`${suvs} vehicles`)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Sort by'), 'km')
    expect(screen.getByTestId('location').textContent).toBe('?body=SUV&sort=km')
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

  it('replaces the history entry while typing, so Back leaves the inventory', async () => {
    const user = userEvent.setup()
    renderInventory(['/start', '/'], 1)

    await user.type(screen.getByLabelText('Search vehicles'), 'ford')
    expect(screen.getByTestId('location')).toHaveTextContent('?q=ford')

    await user.click(screen.getByRole('button', { name: 'Go back' }))
    expect(screen.getByText('Start page')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search vehicles')).not.toBeInTheDocument()
  })

  it('links each card to its detail page and never shows a reserve amount', () => {
    renderInventory()
    const cards = screen.getAllByRole('article')
    expect(cards).toHaveLength(200)

    let checked = 0
    for (const card of cards) {
      const link = within(card).getByRole('link')
      const href = link.getAttribute('href') ?? ''
      expect(href).toMatch(/^\/vehicles\/[^/?#]+$/)
      const vehicle = vehicles.find((v) => href === `/vehicles/${v.id}`)!
      expect(vehicle).toBeDefined()
      expect(link).toHaveTextContent(`${vehicle.year} ${vehicle.make} ${vehicle.model}`)
      // A reserve equal to the card's own displayed price cannot be told apart from it, so skip those.
      const shown = vehicle.current_bid ?? vehicle.starting_bid
      if (vehicle.reserve_price === null || vehicle.reserve_price === shown) continue
      expect(card).not.toHaveTextContent(formatCAD(vehicle.reserve_price))
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })
})
