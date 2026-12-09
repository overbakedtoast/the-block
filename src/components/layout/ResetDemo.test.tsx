import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { vehicles } from '../../data/vehicles'
import { addBid, clearDemoData, getAllBids, getAnchor, setAnchor } from '../../lib/storage'
import ResetDemo from './ResetDemo'

const QUESTION = 'Reset the demo? This clears your bids and purchases and restarts all auction times.'

function storeDemoData() {
  setAnchor({ offsetMs: 1, createdAt: Date.now() })
  addBid({ vehicleId: vehicles[0].id, amount: vehicles[0].starting_bid, placedAt: new Date().toISOString() })
}

afterEach(() => {
  clearDemoData()
})

describe('ResetDemo', () => {
  it('asks first, then clears the bids and the time anchor and reloads', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    storeDemoData()
    render(<ResetDemo reload={reload} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    const dialog = screen.getByRole('dialog', { name: 'Reset demo' })
    expect(dialog).toHaveTextContent(QUESTION)
    expect(reload).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(getAllBids()).toEqual([])
    expect(getAnchor()).toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does nothing on Cancel', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    const clear = vi.fn(() => true)
    storeDemoData()
    render(<ResetDemo clear={clear} reload={reload} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(clear).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
    expect(getAllBids()).toHaveLength(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset demo' })).toHaveFocus()
  })

  it('shows an error instead of reloading when storage could not be cleared', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    render(<ResetDemo clear={() => false} reload={reload} />)

    await user.click(screen.getByRole('button', { name: 'Reset demo' }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't reset the demo. Your browser storage may be unavailable.")
  })
})
