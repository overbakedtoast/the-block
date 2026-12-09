import type { ReserveStatus } from '../../lib/bidding'
import './ReserveChip.css'

const LABELS: Record<ReserveStatus, string> = {
  met: 'Reserve met',
  not_met: 'Reserve not met',
  none: 'No reserve',
}

/** Takes only the status, so the reserve amount never reaches the UI. */
export default function ReserveChip({ status }: { status: ReserveStatus }) {
  return <span className={`chip reserve-chip reserve-chip--${status}`}>{LABELS[status]}</span>
}
