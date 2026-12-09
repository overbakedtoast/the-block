import { PAGE_SIZES, type PageSize } from '../../lib/pagination'

interface PerPageSelectProps {
  value: PageSize
  onChange: (perPage: PageSize) => void
}

export default function PerPageSelect({ value, onChange }: PerPageSelectProps) {
  return (
    <div className="sort-select">
      <label htmlFor="per-page-select">Per page</label>
      <select
        id="per-page-select"
        className="select"
        value={value}
        onChange={(event) => onChange(Number(event.target.value) as PageSize)}
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={size}>
            {size}
          </option>
        ))}
      </select>
    </div>
  )
}
