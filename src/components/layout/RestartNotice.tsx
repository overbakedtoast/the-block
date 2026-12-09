import { useState } from 'react'
import { useAuctionClock } from '../../hooks/useAuctionClock'
import './Notice.css'

/** Shown once per page load when renewing the 24-hour time anchor cleared the buyer's bids. */
export default function RestartNotice() {
  const { bidsCleared } = useAuctionClock()
  const [dismissed, setDismissed] = useState(false)
  if (!bidsCleared || dismissed) return null
  return (
    <div className="notice" role="status">
      <p className="notice__text">Auctions restarted; your earlier bids and purchases were cleared.</p>
      <button type="button" className="button notice__dismiss" onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </div>
  )
}
