import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { vehicles } from './data/vehicles'
import { ANCHOR_TTL_MS, computeOffsetMs } from './lib/auctionTime'
import { addBid, clearDemoData, getAllBids, getAnchor, setAnchor } from './lib/storage'

const NOTICE = 'Auctions restarted; your earlier bids and purchases were cleared.'

/** An anchor old enough to be replaced on the next page load. */
function storeExpiredAnchor() {
  const createdAt = Date.now() - ANCHOR_TTL_MS - 1_000
  setAnchor({ offsetMs: computeOffsetMs(vehicles, createdAt), createdAt })
}

afterEach(() => {
  vi.restoreAllMocks()
  clearDemoData()
})

describe('restart notice', () => {
  it('appears when a renewed anchor cleared earlier bids, and can be dismissed', async () => {
    const user = userEvent.setup()
    storeExpiredAnchor()
    addBid({ vehicleId: vehicles[0].id, amount: 1, placedAt: new Date().toISOString() })
    render(<App />)

    expect(screen.getByText(NOTICE)).toBeInTheDocument()
    expect(getAllBids()).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it('does not appear when the renewal had no bids to clear', () => {
    storeExpiredAnchor()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })

  it('does not appear while the stored anchor is still current', () => {
    const now = Date.now()
    setAnchor({ offsetMs: computeOffsetMs(vehicles, now), createdAt: now })
    addBid({ vehicleId: vehicles[0].id, amount: 1, placedAt: new Date().toISOString() })
    render(<App />)
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
    expect(getAllBids()).toHaveLength(1)
  })
})

describe('app shell', () => {
  it('puts a skip link first in the tab order that moves focus to the main content', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.tab()
    const skip = screen.getByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveFocus()

    await user.click(skip)
    expect(screen.getByRole('main')).toHaveFocus()
    expect(window.location.hash).toBe('')
  })

  it('has a footer with the demo note and the Reset demo button', () => {
    render(<App />)
    const footer = screen.getByRole('contentinfo')
    expect(footer).toHaveTextContent('Demo data · prices in CAD')
    expect(within(footer).getByRole('button', { name: 'Reset demo' })).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: 'Reset demo' })).not.toBeInTheDocument()
  })
})

describe('storage notice', () => {
  const NOT_SAVING = "Your browser isn't saving data; bids will be lost on reload."

  it('warns when the time anchor could not be saved', () => {
    const setItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.endsWith('anchor')) throw new DOMException('Quota exceeded', 'QuotaExceededError')
      setItem.call(this, key, value)
    })
    render(<App />)
    expect(screen.getByText(NOT_SAVING)).toBeInTheDocument()
    expect(getAnchor()).toBeNull()
  })

  it('stays hidden when the anchor was saved', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
    expect(screen.queryByText(NOT_SAVING)).not.toBeInTheDocument()
  })
})
