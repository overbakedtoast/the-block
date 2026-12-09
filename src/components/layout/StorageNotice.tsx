import { useAuctionClock } from '../../hooks/useAuctionClock'
import './Notice.css'

/** Shown when this page load could not store its time anchor, so nothing the buyer does will last. */
export default function StorageNotice() {
  const { anchorSaved } = useAuctionClock()
  if (anchorSaved) return null
  return (
    <div className="notice" role="status">
      <p className="notice__text">Your browser isn't saving data; bids will be lost on reload.</p>
    </div>
  )
}
