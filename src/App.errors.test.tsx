import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { clearDemoData } from './lib/storage'

// Every unknown path renders NotFound; make it throw so a route fails inside the real App.
vi.mock('./pages/NotFound', () => ({
  default: function Broken(): never {
    throw new Error('render failed')
  },
}))

// React, jsdom and the boundary all report the caught error; keep the test output clean.
const silence = (event: ErrorEvent) => event.preventDefault()
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.addEventListener('error', silence)
  window.history.pushState({}, '', '/no-such-page')
})
afterEach(() => {
  window.removeEventListener('error', silence)
  window.history.pushState({}, '', '/')
  vi.restoreAllMocks()
  clearDemoData()
})

describe('a page that fails to render', () => {
  it('shows the error page, and the header link takes the buyer to a working inventory', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeInTheDocument()

    await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'The Block' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Something went wrong' })).not.toBeInTheDocument()
  })

  it('keeps the footer Reset demo working', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeInTheDocument()

    await user.click(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Reset demo' }))
    expect(screen.getByRole('dialog', { name: 'Reset demo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
