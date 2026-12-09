import { formatGrade } from '../../lib/format'
import { gradeBand } from '../../lib/grade'
import './GradeBadge.css'

export default function GradeBadge({ grade }: { grade: number }) {
  const band = gradeBand(grade)
  return (
    <span className={`chip grade-badge grade-badge--${band}`}>
      <span className="visually-hidden">Condition grade </span>
      {formatGrade(grade)}
      <span className="visually-hidden">, {band}</span>
    </span>
  )
}
