import { useAuctionClock } from '../../hooks/useAuctionClock'
import { auctionStatus } from '../../lib/auctionTime'
import { formatCountdown } from '../../lib/format'
import './StatusChip.css'

interface StatusChipProps {
  startsAt: number
  endsAt: number
  /** The buyer used Buy Now: for them the auction is over, so the chip says so instead of counting down. */
  purchased?: boolean
}

/** Reads the 1s clock itself, so only this chip re-renders on each tick. */
export default function StatusChip({ startsAt, endsAt, purchased = false }: StatusChipProps) {
  const { now } = useAuctionClock()
  if (purchased) return <span className="chip status-chip status-chip--purchased">Purchased</span>
  const status = auctionStatus(startsAt, now)
  const text =
    status === 'live'
      ? `Live · Ends in ${formatCountdown(endsAt - now)}`
      : status === 'upcoming'
        ? `Starts in ${formatCountdown(startsAt - now)}`
        : 'Ended'
  return <span className={`chip status-chip status-chip--${status}`}>{text}</span>
}
