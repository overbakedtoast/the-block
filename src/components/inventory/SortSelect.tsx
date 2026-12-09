import { SORT_OPTIONS, type SortKey } from '../../lib/inventory'

interface SortSelectProps {
  value: SortKey
  onChange: (sort: SortKey) => void
}

export default function SortSelect({ value, onChange }: SortSelectProps) {
  return (
    <div className="sort-select">
      <label htmlFor="sort-select">Sort by</label>
      <select
        id="sort-select"
        className="select"
        value={value}
        onChange={(event) => onChange(event.target.value as SortKey)}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
