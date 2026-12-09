import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useSearchParams } from 'react-router-dom'
import EmptyState from '../components/inventory/EmptyState'
import FilterPanel from '../components/inventory/FilterPanel'
import Pagination from '../components/inventory/Pagination'
import PerPageSelect from '../components/inventory/PerPageSelect'
import SortSelect from '../components/inventory/SortSelect'
import VehicleCard from '../components/inventory/VehicleCard'
import { vehicles } from '../data/vehicles'
import { useAuctionClock } from '../hooks/useAuctionClock'
import {
  DEFAULT_FILTERS,
  buildRows,
  buyerStanding,
  countActiveFilters,
  countHiddenByDefaultStatus,
  deriveAuctionState,
  filterVehicles,
  getFacets,
  parseFilters,
  serializeFilters,
  sortVehicles,
  type Filters,
} from '../lib/inventory'
import { paginate } from '../lib/pagination'
import { getAllBids, getFiltersHidden, setFiltersHidden } from '../lib/storage'
import './InventoryPage.css'

const facets = getFacets(vehicles)

export default function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { search } = useLocation()
  const { offsetMs, now } = useAuctionClock()
  const [myBids] = useState(() => getAllBids())
  // Mobile: the filter panel starts closed. Desktop: the sidebar starts as the buyer last left it.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sidebarHidden, setSidebarHidden] = useState(getFiltersHidden)
  const countRef = useRef<HTMLDivElement>(null)

  const filters = useMemo(() => parseFilters(searchParams, facets), [searchParams])

  // Auction state only changes with the buyer's bids, so each vehicle keeps the same state object
  // across ticks. Timing is rebuilt from the real clock every second (cheap for 200 rows), so
  // filtering, ordering and the status chips always agree.
  const states = useMemo(() => new Map(vehicles.map((v) => [v.id, deriveAuctionState(v, myBids)])), [myBids])
  const rows = useMemo(() => buildRows(vehicles, states, offsetMs, now), [states, offsetMs, now])
  const results = useMemo(() => sortVehicles(filterVehicles(rows, filters), filters.sort), [rows, filters])
  // A page past the end (an old link, or fewer results now) shows the last page.
  const paged = paginate(results, filters.page, filters.perPage)

  // replace: filter changes (including each keystroke in search) update the URL without piling up history.
  // Any change other than the page itself starts again from page 1.
  const updateFilters = (patch: Partial<Filters>) =>
    setSearchParams(serializeFilters({ ...filters, page: 1, ...patch }), { replace: true })
  // The panel's Clear all keeps the search; the empty state's Clear filters resets everything but sort.
  // Both keep the page size.
  const clearPanelFilters = () =>
    updateFilters({ ...DEFAULT_FILTERS, q: filters.q, sort: filters.sort, perPage: filters.perPage })
  const clearAll = () => updateFilters({ ...DEFAULT_FILTERS, sort: filters.sort, perPage: filters.perPage })
  // Widens the Live default to every status, keeping the search and everything else. The button
  // goes away with the empty state, so focus moves to the result count, which stays on the page.
  const searchAllAuctions = () => {
    updateFilters({ status: [] })
    countRef.current?.focus()
  }

  // Takes keyboard and screen-reader users to the top of the new page.
  const goToPage = (page: number) => {
    updateFilters({ page })
    const count = countRef.current
    if (!count) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    // scrollIntoView is missing in jsdom.
    count.scrollIntoView?.({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
    count.focus({ preventScroll: true })
  }

  const activeCount = countActiveFilters(filters)

  // Mobile: closes the filter panel and takes the buyer to the results they just narrowed.
  // flushSync closes the panel first, so focus lands on the count with the panel already gone.
  const showResults = () => {
    flushSync(() => setFiltersOpen(false))
    countRef.current?.focus()
  }

  const toggleSidebar = () => {
    const next = !sidebarHidden
    setSidebarHidden(next)
    setFiltersHidden(next)
  }

  useEffect(() => {
    const previous = document.title
    document.title = 'Inventory · The Block'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <main id="main" tabIndex={-1} className="page inventory">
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
          <PerPageSelect value={filters.perPage} onChange={(perPage) => updateFilters({ perPage })} />
          <button
            type="button"
            className="button inventory__filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="inventory-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            Filters{activeCount > 0 ? ` (${activeCount})` : ''}
          </button>
          {/* Desktop only (hidden on mobile by CSS): hides the sidebar so the results take the full width. */}
          <button
            type="button"
            className="button inventory__sidebar-toggle"
            aria-expanded={!sidebarHidden}
            aria-controls="inventory-filters"
            onClick={toggleSidebar}
          >
            {sidebarHidden ? `Show filters${activeCount > 0 ? ` (${activeCount})` : ''}` : 'Hide filters'}
          </button>
        </div>
      </div>

      <div className={`inventory__layout${sidebarHidden ? ' inventory__layout--full' : ''}`}>
        <aside
          id="inventory-filters"
          className={`inventory__filters${filtersOpen ? ' inventory__filters--open' : ''}${sidebarHidden ? ' inventory__filters--hidden-desktop' : ''}`}
          aria-label="Filters"
        >
          <FilterPanel filters={filters} facets={facets} onChange={updateFilters} onClear={clearPanelFilters} />
          {/* Mobile only (hidden on desktop by CSS): sticks to the bottom of the open panel. */}
          <div className="inventory__filters-footer">
            <button type="button" className="button button--primary inventory__show-results" onClick={showResults}>
              Show {results.length} {results.length === 1 ? 'result' : 'results'}
            </button>
          </div>
        </aside>

        <section className="inventory__results" aria-label="Results">
          {/* Focus target after "Show N results" and page changes, so both lines are read on arrival. */}
          <div ref={countRef} className="inventory__summary" tabIndex={-1}>
            <p id="inventory-count" className="inventory__count" aria-live="polite" aria-atomic="true">
              {results.length} {results.length === 1 ? 'vehicle' : 'vehicles'}
            </p>
            {/* Not a live region: the count already announces changes, so a page flip is not read twice. */}
            {paged.totalPages > 1 && (
              <p className="inventory__range">
                Showing {paged.start}–{paged.end} of {paged.total}
              </p>
            )}
          </div>
          {results.length === 0 ? (
            <EmptyState
              onClear={clearAll}
              hiddenCount={countHiddenByDefaultStatus(rows, filters)}
              narrowed={filters.q.trim() !== '' || activeCount > 0}
              onSearchAll={searchAllAuctions}
            />
          ) : (
            <ul className="inventory__grid">
              {paged.items.map((row) => (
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
          <Pagination page={paged.page} totalPages={paged.totalPages} onChange={goToPage} />
        </section>
      </div>
    </main>
  )
}
