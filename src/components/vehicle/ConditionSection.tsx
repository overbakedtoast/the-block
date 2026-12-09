import { gradeDescription } from '../../lib/grade'
import type { Vehicle } from '../../types/vehicle'
import GradeBadge from '../ui/GradeBadge'
import './ConditionSection.css'

const TITLE_WARNINGS = {
  salvage: { label: 'Salvage title', text: 'An insurer declared this vehicle a total loss.' },
  rebuilt: { label: 'Rebuilt title', text: 'Previously a salvage vehicle, since repaired and re-inspected for road use.' },
} as const

export default function ConditionSection({ vehicle }: { vehicle: Vehicle }) {
  const { condition_grade: grade, condition_report, damage_notes, title_status } = vehicle
  return (
    <section className="detail-section" aria-labelledby="condition-heading">
      <h2 id="condition-heading" className="detail-section__title">
        Condition
      </h2>
      <p className="condition__grade">
        <GradeBadge grade={grade} />
        <span>{gradeDescription(grade)}</span>
      </p>

      {title_status === 'clean' ? (
        <p className="condition__title-clean">Clean title</p>
      ) : (
        <div className="condition__title-warning" role="note">
          <strong>{TITLE_WARNINGS[title_status].label}</strong>
          <span>{TITLE_WARNINGS[title_status].text}</span>
        </div>
      )}

      <h3 className="condition__subtitle">Condition report</h3>
      <p className="condition__report">{condition_report}</p>

      <h3 className="condition__subtitle">Damage notes</h3>
      {damage_notes.length === 0 ? (
        <p className="condition__none">No damage reported</p>
      ) : (
        <ul className="condition__damage">
          {damage_notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
