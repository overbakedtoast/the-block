import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from './ErrorBoundary'

function Broken(): never {
  throw new Error('render failed')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>Inventory works</p>
      </ErrorBoundary>,
    )
    expect(screen.getByText('Inventory works')).toBeInTheDocument()
  })

  it('shows a friendly page with a way back and a Reset demo hint when a child throws', () => {
    // React, jsdom and the boundary all report the caught error; keep the test output clean.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const silence = (event: ErrorEvent) => event.preventDefault()
    window.addEventListener('error', silence)
    try {
      render(
        <ErrorBoundary>
          <Broken />
        </ErrorBoundary>,
      )
    } finally {
      window.removeEventListener('error', silence)
    }

    expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to inventory' })).toHaveAttribute('href', '/')
    expect(screen.getByText("This page couldn't be shown.")).toBeInTheDocument()
    expect(
      screen.getByText(
        'If it keeps happening, Reset demo (at the bottom of the page) clears your bids and purchases and restarts the auctions.',
      ),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('most likely cause')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(consoleError).toHaveBeenCalled()
  })
})
