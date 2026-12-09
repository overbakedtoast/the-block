import { useId, useState, type ReactNode } from 'react'
import {
  AUCTION_STATUSES,
  GRADE_OPTIONS,
  countActiveFilters,
  countStatusFilter,
  parsePrice,
  type Facets,
  type Filters,
} from '../../lib/inventory'
import { BODY_STYLES, TITLE_STATUSES } from '../../types/vehicle'
import './FilterPanel.css'

interface FilterPanelProps {
  filters: Filters
  facets: Facets
  onChange: (patch: Partial<Filters>) => void
  onClear: () => void
}

const STATUS_LABELS = { live: 'Live', upcoming: 'Upcoming', ended: 'Ended' } as const
const BODY_LABELS = { SUV: 'SUV', sedan: 'Sedan', truck: 'Truck', hatchback: 'Hatchback', coupe: 'Coupe' } as const
const TITLE_LABELS = { clean: 'Clean', rebuilt: 'Rebuilt', salvage: 'Salvage' } as const

interface FilterGroupProps {
  title: string
  /** Active filters in this group, shown in the header so a collapsed group never hides one silently. */
  count: number
  defaultOpen?: boolean
  children: ReactNode
}

/**
 * A collapsible group: the header button shows or hides the body. Open/closed is UI-only state. A
 * group with an active filter starts open, whatever its default.
 */
function FilterGroup({ title, count, defaultOpen = false, children }: FilterGroupProps) {
  const bodyId = useId()
  const [open, setOpen] = useState(defaultOpen || count > 0)
  return (
    <div className="filter-group">
      <h3 className="filter-group__heading">
        <button
          type="button"
          className="filter-group__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
        >
          <span>{count > 0 ? `${title} (${count})` : title}</span>
          <span className="filter-group__chevron" aria-hidden="true" />
        </button>
      </h3>
      <div id={bodyId} className="filter-group__body" hidden={!open}>
        {children}
      </div>
    </div>
  )
}

interface CheckboxGroupProps<T extends string> {
  legend: string
  options: readonly T[]
  selected: readonly T[]
  labelFor?: (value: T) => string
  onChange: (next: T[]) => void
}

function CheckboxGroup<T extends string>({ legend, options, selected, labelFor, onChange }: CheckboxGroupProps<T>) {
  const toggle = (value: T) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])
  return (
    <fieldset className="filter-fieldset">
      <legend className="visually-hidden">{legend}</legend>
      <div className="filter-group__options">
        {options.map((value) => (
          <label key={value} className="filter-check">
            <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} />
            {labelFor ? labelFor(value) : value}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function FilterPanel({ filters, facets, onChange, onClear }: FilterPanelProps) {
  const id = useId()
  const active = countActiveFilters(filters)

  return (
    <div className="filter-panel">
      <div className="filter-panel__header">
        <h2 className="filter-panel__title">Filters</h2>
        {active > 0 && (
          <button type="button" className="filter-panel__clear" onClick={onClear}>
            Clear all
          </button>
        )}
      </div>

      <FilterGroup title="Auction status" count={countStatusFilter(filters.status)} defaultOpen>
        <CheckboxGroup
          legend="Auction status"
          options={AUCTION_STATUSES}
          selected={filters.status}
          labelFor={(v) => STATUS_LABELS[v]}
          onChange={(status) => onChange({ status })}
        />
      </FilterGroup>

      <FilterGroup
        title="Price"
        count={(filters.minPrice !== null ? 1 : 0) + (filters.maxPrice !== null ? 1 : 0)}
        defaultOpen
      >
        <fieldset className="filter-fieldset">
          <legend className="visually-hidden">Price (CAD)</legend>
          <div className="filter-price">
            <label htmlFor={`${id}-min-price`}>
              Min
              <input
                id={`${id}-min-price`}
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                placeholder="Any"
                value={filters.minPrice ?? ''}
                onChange={(e) => onChange({ minPrice: parsePrice(e.target.value) })}
              />
            </label>
            <label htmlFor={`${id}-max-price`}>
              Max
              <input
                id={`${id}-max-price`}
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                placeholder="Any"
                value={filters.maxPrice ?? ''}
                onChange={(e) => onChange({ maxPrice: parsePrice(e.target.value) })}
              />
            </label>
          </div>
        </fieldset>
      </FilterGroup>

      <FilterGroup title="Minimum condition grade" count={filters.minGrade !== null ? 1 : 0}>
        <label className="visually-hidden" htmlFor={`${id}-grade`}>
          Minimum condition grade
        </label>
        <select
          id={`${id}-grade`}
          className="select"
          value={filters.minGrade ?? ''}
          onChange={(e) => onChange({ minGrade: e.target.value === '' ? null : Number(e.target.value) })}
        >
          <option value="">Any grade</option>
          {GRADE_OPTIONS.map((grade) => (
            <option key={grade} value={grade}>
              {grade.toFixed(1)} and up
            </option>
          ))}
        </select>
      </FilterGroup>

      <FilterGroup title="Buy Now" count={filters.buyNow ? 1 : 0}>
        <label className="filter-check">
          <input type="checkbox" checked={filters.buyNow} onChange={(e) => onChange({ buyNow: e.target.checked })} />
          Has Buy Now price
        </label>
      </FilterGroup>

      <FilterGroup title="Body style" count={filters.body.length}>
        <CheckboxGroup
          legend="Body style"
          options={BODY_STYLES}
          selected={filters.body}
          labelFor={(v) => BODY_LABELS[v]}
          onChange={(body) => onChange({ body })}
        />
      </FilterGroup>

      <FilterGroup title="Title status" count={filters.title.length}>
        <CheckboxGroup
          legend="Title status"
          options={TITLE_STATUSES}
          selected={filters.title}
          labelFor={(v) => TITLE_LABELS[v]}
          onChange={(title) => onChange({ title })}
        />
      </FilterGroup>

      <FilterGroup title="Make" count={filters.make.length}>
        <CheckboxGroup legend="Make" options={facets.makes} selected={filters.make} onChange={(make) => onChange({ make })} />
      </FilterGroup>

      <FilterGroup title="Province" count={filters.province.length}>
        <CheckboxGroup
          legend="Province"
          options={facets.provinces}
          selected={filters.province}
          onChange={(province) => onChange({ province })}
        />
      </FilterGroup>
    </div>
  )
}
