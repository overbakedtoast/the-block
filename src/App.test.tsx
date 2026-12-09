import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App'
import { vehicles } from './data/vehicles'
import { ANCHOR_TTL_MS, computeOffsetMs } from './lib/auctionTime'
import { addBid, clearDemoData, getAllBids, setAnchor } from './lib/storage'

const NOTICE = 'Auctions restarted; your earlier bids and purchases were cleared.'

/** An anchor old enough to be replaced on the next page load. */
function storeExpiredAnchor() {
  const createdAt = Date.now() - ANCHOR_TTL_MS - 1_000
  setAnchor({ offsetMs: computeOffsetMs(vehicles, createdAt), createdAt })
}

afterEach(() => {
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
