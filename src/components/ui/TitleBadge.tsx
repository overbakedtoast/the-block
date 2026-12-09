import type { TitleStatus } from '../../types/vehicle'
import './TitleBadge.css'

/** Warns about rebuilt or salvage titles; renders nothing for a clean title. */
export default function TitleBadge({ status }: { status: TitleStatus }) {
  if (status === 'clean') return null
  return <span className="chip title-badge">{status === 'rebuilt' ? 'Rebuilt title' : 'Salvage title'}</span>
}
