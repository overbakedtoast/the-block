import { useEffect, useState } from 'react'
import { useAuctionClock } from '../../hooks/useAuctionClock'
import { getAuctionTiming } from '../../lib/auctionTime'
import { hasBidRoom, priceLabel } from '../../lib/bidding'
import { formatCAD, formatCountdown } from '../../lib/format'
import { deriveAuctionState, displayPrice } from '../../lib/inventory'
import type { BidRecord } from '../../lib/storage'
import type { Vehicle } from '../../types/vehicle'
import { BID_PANEL_ID } from './BidPanel'
import './MobileBidBar.css'

interface MobileBidBarProps {
  vehicle: Vehicle
  myBids: readonly BidRecord[]
}

/**
 * Fixed bottom bar below the desktop breakpoint: the price and a shortcut to the bid panel. Hidden
 * while the panel itself is on screen, and not rendered once the auction is over for this buyer.
 * Reads the clock itself, so only the bar re-renders on each tick.
 */
export default function MobileBidBar({ vehicle, myBids }: MobileBidBarProps) {
  const { offsetMs, now } = useAuctionClock()
  const { status, startsAt } = getAuctionTiming(vehicle, offsetMs, now)
  const state = deriveAuctionState(vehicle, myBids)
  // null until the first observer report: the bar starts hidden, without sliding, so it never flashes
  // in over a panel that is already on screen. Without IntersectionObserver (jsdom, very old
  // browsers) the panel counts as off screen and the bar just shows.
  const [panelOnScreen, setPanelOnScreen] = useState<boolean | null>(() =>
    typeof IntersectionObserver === 'undefined' ? false : null,
  )
  const shown = status !== 'ended' && !state.purchased

  useEffect(() => {
    const panel = document.getElementById(BID_PANEL_ID)
    if (!shown || !panel || typeof IntersectionObserver === 'undefined') return
    // One element is observed, so the last entry is its latest state.
    const observer = new IntersectionObserver((entries) => setPanelOnScreen(entries[entries.length - 1].isIntersecting))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [shown])

  if (!shown) return null

  const live = status === 'live'
  const goToPanel = () => {
    const panel = document.getElementById(BID_PANEL_ID)
    if (!panel) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    // scrollIntoView is missing in jsdom.
    panel.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    panel.focus({ preventScroll: true })
  }

  return (
    <div
      className={`mobile-bid-bar${panelOnScreen !== false ? ' mobile-bid-bar--hidden' : ''}${panelOnScreen === null ? ' mobile-bid-bar--unmeasured' : ''}`}
    >
      <div className="mobile-bid-bar__price">
        <span className="mobile-bid-bar__label">
          {live ? priceLabel(state, status) : `Starts in ${formatCountdown(startsAt - now)}`}
        </span>
        <span className="mobile-bid-bar__amount">{formatCAD(displayPrice(state))}</span>
      </div>
      <button type="button" className="button button--primary mobile-bid-bar__button" onClick={goToPanel}>
        {live && hasBidRoom(state) ? 'Place a bid' : 'View auction'}
      </button>
    </div>
  )
}
