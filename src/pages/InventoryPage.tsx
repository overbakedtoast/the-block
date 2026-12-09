import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import EmptyState from '../components/EmptyState'
import FilterPanel from '../components/FilterPanel'
import SortSelect from '../components/SortSelect'
import VehicleCard from '../components/VehicleCard'
import { vehicles } from '../data/vehicles'
import { useAuctionClock } from '../hooks/useAuctionClock'
import {
  DEFAULT_FILTERS,
  buildRows,
  buyerStanding,
  countActiveFilters,
  deriveAuctionState,
  filterVehicles,
  getFacets,
  parseFilters,
  serializeFilters,
  sortVehicles,
  type Filters,
} from '../lib/inventory'
import { getAllBids } from '../lib/storage'
import './InventoryPage.css'

const facets = getFacets(vehicles)

export default function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { search } = useLocation()
  const { offsetMs, now } = useAuctionClock()
  const [myBids] = useState(() => getAllBids())
  const [filtersOpen, setFiltersOpen] = useState(false)

  const filters = useMemo(() => parseFilters(searchParams, facets), [searchParams])

  // Auction state only changes with the buyer's bids, so each vehicle keeps the same state object
  // across ticks. Timing is rebuilt from the real clock every second (cheap for 200 rows), so
  // filtering, ordering and the status chips always agree.
  const states = useMemo(() => new Map(vehicles.map((v) => [v.id, deriveAuctionState(v, myBids)])), [myBids])
  const rows = useMemo(() => buildRows(vehicles, states, offsetMs, now), [states, offsetMs, now])
  const results = useMemo(() => sortVehicles(filterVehicles(rows, filters), filters.sort), [rows, filters])

  // replace: filter changes (including each keystroke in search) update the URL without piling up history.
  const updateFilters = (patch: Partial<Filters>) =>
    setSearchParams(serializeFilters({ ...filters, ...patch }), { replace: true })
  // The panel's Clear all keeps the search; the empty state's Clear filters resets everything but sort.
  const clearPanelFilters = () => updateFilters({ ...DEFAULT_FILTERS, q: filters.q, sort: filters.sort })
  const clearAll = () => updateFilters({ ...DEFAULT_FILTERS, sort: filters.sort })

  const activeCount = countActiveFilters(filters)

  return (
    <main className="page inventory">
      <div className="inventory__header">
        <h1 className="inventory__title">Inventory</h1>
        <div className="inventory__controls">
          <div className="inventory__search">
            <label htmlFor="inventory-search" className="visually-hidden">
              Search vehicles
            </label>
            <input
              id="inventory-search"
              className="input"
              type="search"
              placeholder="Search make, model, VIN, lot, dealer or city"
              value={filters.q}
              onChange={(e) => updateFilters({ q: e.target.value })}
            />
          </div>
          <SortSelect value={filters.sort} onChange={(sort) => updateFilters({ sort })} />
          <button
            type="button"
            className="button inventory__filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="inventory-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filters{activeCount > 0 ? ` (${activeCount} active)` : ''}
          </button>
        </div>
      </div>

      <div className="inventory__layout">
        <aside
          id="inventory-filters"
          className={`inventory__filters${filtersOpen ? ' inventory__filters--open' : ''}`}
          aria-label="Filters"
        >
          <FilterPanel filters={filters} facets={facets} onChange={updateFilters} onClear={clearPanelFilters} />
        </aside>

        <section className="inventory__results" aria-label="Results">
          <p id="inventory-count" className="inventory__count" aria-live="polite">
            {results.length} {results.length === 1 ? 'vehicle' : 'vehicles'}
          </p>
          {results.length === 0 ? (
            <EmptyState onClear={clearAll} />
          ) : (
            <ul className="inventory__grid">
              {results.map((row) => (
                <li key={row.vehicle.id}>
                  <VehicleCard
                    vehicle={row.vehicle}
                    state={row.state}
                    startsAt={row.timing.startsAt}
                    endsAt={row.timing.endsAt}
                    status={row.timing.status}
                    from={search}
                    standing={buyerStanding(row.vehicle, myBids, row.timing.status)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
