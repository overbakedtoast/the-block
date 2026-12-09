import { BODY_STYLES, TITLE_STATUSES, type BodyStyle, type TitleStatus, type Vehicle } from '../types/vehicle'
import { getAuctionTiming, type AuctionStatus, type AuctionTiming } from './auctionTime'
import { reserveStatus, type AuctionState } from './bidding'
import { DEFAULT_PAGE_SIZE, isPageSize, type PageSize } from './pagination'
import type { BidRecord } from './storage'

export const AUCTION_STATUSES = ['live', 'upcoming', 'ended'] as const satisfies readonly AuctionStatus[]

export const SORT_OPTIONS = [
  { value: 'ending', label: 'Ending soonest' },
  { value: 'year', label: 'Newest model year' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'km', label: 'Lowest km' },
  { value: 'grade', label: 'Best condition' },
] as const

export type SortKey = (typeof SORT_OPTIONS)[number]['value']

/** The minimum condition grades the filter offers. */
export const GRADE_OPTIONS: readonly number[] = [4.5, 4, 3, 2]

export interface Filters {
  q: string
  body: BodyStyle[]
  make: string[]
  title: TitleStatus[]
  province: string[]
  status: AuctionStatus[]
  minGrade: number | null
  minPrice: number | null
  maxPrice: number | null
  buyNow: boolean
  sort: SortKey
  /** 1-based; a page past the end is clamped when the list is paginated. */
  page: number
  perPage: PageSize
}

export const DEFAULT_FILTERS: Filters = {
  q: '',
  body: [],
  make: [],
  title: [],
  province: [],
  // Buyers come to bid on what is open now. An empty list means every status.
  status: ['live'],
  minGrade: null,
  minPrice: null,
  maxPrice: null,
  buyNow: false,
  sort: 'ending',
  page: 1,
  perPage: DEFAULT_PAGE_SIZE,
}

/** One vehicle with everything the list needs to filter, sort and display it. */
export interface InventoryRow {
  vehicle: Vehicle
  timing: AuctionTiming
  state: AuctionState
}

// URL format: multi-value filters repeat their key (?body=SUV&body=truck), defaults are
// omitted, and values the filter panel cannot show are ignored rather than rejected.
// Status defaults to Live, so "every status" needs its own value: ?status=all.

/** The status URL value for "no status filter". */
const STATUS_ALL_PARAM = 'all'

function isDefaultStatus(status: readonly AuctionStatus[]): boolean {
  const defaults = DEFAULT_FILTERS.status
  return status.length === defaults.length && defaults.every((s) => status.includes(s))
}

/** Active filters in the status group: none at the default, 1 for every status, else one per status. */
export function countStatusFilter(status: readonly AuctionStatus[]): number {
  if (isDefaultStatus(status)) return 0
  return status.length === 0 ? 1 : status.length
}

function pickAllowed<T extends string>(values: string[], allowed: readonly T[]): T[] {
  return [...new Set(values)].filter((value): value is T => (allowed as readonly string[]).includes(value))
}

/** Keeps values that name a facet (case-insensitive), spelled as the facet is. */
function pickFacets(values: string[], facets: readonly string[]): string[] {
  const byKey = new Map(facets.map((facet) => [facet.toLowerCase(), facet]))
  const picked = values.map((value) => byKey.get(value.trim().toLowerCase()))
  return [...new Set(picked.filter((facet): facet is string => facet !== undefined))]
}

function parseNumber(value: string | null, min: number, max: number): number | null {
  if (value === null || value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

/** A price typed or read from the URL: a non-negative safe number, or null when empty or invalid. */
export function parsePrice(value: string | null): number | null {
  return parseNumber(value, 0, Number.MAX_SAFE_INTEGER)
}

function parseGrade(value: string | null): number | null {
  const grade = parseNumber(value, 0, 5)
  return grade !== null && GRADE_OPTIONS.includes(grade) ? grade : null
}

/** A whole page number of 1 or more, else page 1. */
function parsePage(value: string | null): number {
  const page = parseNumber(value, 1, Number.MAX_SAFE_INTEGER)
  return page !== null && Number.isInteger(page) ? page : 1
}

function parsePerPage(value: string | null): PageSize {
  const perPage = parseNumber(value, 1, Number.MAX_SAFE_INTEGER)
  return perPage !== null && isPageSize(perPage) ? perPage : DEFAULT_PAGE_SIZE
}

/** "all" (with or without other values) means every status; nothing usable means the default. */
function parseStatus(values: string[]): AuctionStatus[] {
  if (values.includes(STATUS_ALL_PARAM)) return []
  const status = pickAllowed(values, AUCTION_STATUSES)
  return status.length > 0 ? status : [...DEFAULT_FILTERS.status]
}

export function parseFilters(params: URLSearchParams, facets: Facets): Filters {
  const sort = params.get('sort')
  return {
    q: params.get('q') ?? '',
    body: pickAllowed(params.getAll('body'), BODY_STYLES),
    make: pickFacets(params.getAll('make'), facets.makes),
    title: pickAllowed(params.getAll('title'), TITLE_STATUSES),
    province: pickFacets(params.getAll('province'), facets.provinces),
    status: parseStatus(params.getAll('status')),
    minGrade: parseGrade(params.get('minGrade')),
    minPrice: parsePrice(params.get('minPrice')),
    maxPrice: parsePrice(params.get('maxPrice')),
    buyNow: params.get('buyNow') === '1',
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as SortKey) : DEFAULT_FILTERS.sort,
    page: parsePage(params.get('page')),
    perPage: parsePerPage(params.get('perPage')),
  }
}

export function serializeFilters(filters: Filters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.q.trim() !== '') params.set('q', filters.q)
  for (const key of ['body', 'make', 'title', 'province'] as const) {
    for (const value of filters[key]) params.append(key, value)
  }
  if (filters.status.length === 0) params.set('status', STATUS_ALL_PARAM)
  else if (!isDefaultStatus(filters.status)) for (const value of filters.status) params.append('status', value)
  for (const key of ['minGrade', 'minPrice', 'maxPrice'] as const) {
    const value = filters[key]
    if (value !== null) params.set(key, String(value))
  }
  if (filters.buyNow) params.set('buyNow', '1')
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort)
  if (filters.page !== DEFAULT_FILTERS.page) params.set('page', String(filters.page))
  if (filters.perPage !== DEFAULT_FILTERS.perPage) params.set('perPage', String(filters.perPage))
  return params
}

/** Number of panel filters in use (search, sort, paging and the default Live status are not counted). */
export function countActiveFilters(filters: Filters): number {
  return (
    filters.body.length +
    filters.make.length +
    filters.title.length +
    filters.province.length +
    countStatusFilter(filters.status) +
    (filters.minGrade !== null ? 1 : 0) +
    (filters.minPrice !== null ? 1 : 0) +
    (filters.maxPrice !== null ? 1 : 0) +
    (filters.buyNow ? 1 : 0)
  )
}

const isBuyNow = (bid: BidRecord) => bid.kind === 'buy_now'

/**
 * The vehicle's auction state with the buyer's own bids applied on top. A Buy Now record counts as
 * one more bid at the Buy Now price and marks the vehicle purchased. Records without a kind are bids.
 */
export function deriveAuctionState(vehicle: Vehicle, myBids: readonly BidRecord[]): AuctionState {
  const mine = myBids.filter((bid) => bid.vehicleId === vehicle.id)
  const amounts = mine.map((bid) => (isBuyNow(bid) ? (vehicle.buy_now_price ?? bid.amount) : bid.amount))
  if (vehicle.current_bid !== null) amounts.push(vehicle.current_bid)
  return {
    starting_bid: vehicle.starting_bid,
    current_bid: amounts.length > 0 ? Math.max(...amounts) : null,
    bid_count: vehicle.bid_count + mine.length,
    reserve_price: vehicle.reserve_price,
    buy_now_price: vehicle.buy_now_price,
    purchased: mine.some(isBuyNow),
  }
}

/**
 * Where the buyer stands on one vehicle. There is no 'outbid': outbid simulation was cut and the
 * data never bids again, so once the buyer's bid is accepted it stays the high bid.
 */
export type BuyerStanding = 'none' | 'high_bidder' | 'won' | 'ended_reserve_not_met' | 'purchased'

export function buyerStanding(vehicle: Vehicle, myBids: readonly BidRecord[], status: AuctionStatus): BuyerStanding {
  const mine = myBids.filter((bid) => bid.vehicleId === vehicle.id)
  if (mine.length === 0) return 'none'
  if (mine.some(isBuyNow)) return 'purchased'
  const state = deriveAuctionState(vehicle, mine)
  // Only reachable through a stored record below the data's bid, which validateBid never accepts.
  if (Math.max(...mine.map((bid) => bid.amount)) !== state.current_bid) return 'none'
  // Bids are only accepted while live; a bid on an upcoming lot can only be stale data, so it counts for nothing.
  if (status === 'upcoming') return 'none'
  if (status === 'live') return 'high_bidder'
  return reserveStatus(state.current_bid, state.reserve_price) === 'not_met' ? 'ended_reserve_not_met' : 'won'
}

/**
 * Pairs each vehicle with its timing at nowMs and its precomputed state. Passing the states in
 * keeps each state object the same across clock ticks, so memoized cards skip re-rendering.
 */
export function buildRows(
  vehicles: readonly Vehicle[],
  states: ReadonlyMap<string, AuctionState>,
  offsetMs: number,
  nowMs: number,
): InventoryRow[] {
  return vehicles.map((vehicle) => ({
    vehicle,
    timing: getAuctionTiming(vehicle, offsetMs, nowMs),
    state: states.get(vehicle.id)!,
  }))
}

/** The price shown on a card and used by the price filter and sorts. */
export function displayPrice(state: AuctionState): number {
  return state.current_bid ?? state.starting_bid
}

function searchText(vehicle: Vehicle): string {
  const { make, model, trim, vin, lot, selling_dealership, city } = vehicle
  return [make, model, trim, vin, lot, selling_dealership, city].join('\n').toLowerCase()
}

/** Every word of the query must appear in at least one searchable field (case-insensitive). */
export function filterVehicles(rows: readonly InventoryRow[], filters: Filters): InventoryRow[] {
  const words = filters.q.toLowerCase().split(/\s+/).filter(Boolean)
  const within = <T>(selected: readonly T[], value: T) => selected.length === 0 || selected.includes(value)

  return rows.filter((row) => {
    const { vehicle } = row
    const price = displayPrice(row.state)
    if (words.length > 0) {
      const text = searchText(vehicle)
      if (!words.every((word) => text.includes(word))) return false
    }
    return (
      within(filters.body, vehicle.body_style) &&
      within(filters.make, vehicle.make) &&
      within(filters.title, vehicle.title_status) &&
      within(filters.province, vehicle.province) &&
      within(filters.status, row.timing.status) &&
      (filters.minGrade === null || vehicle.condition_grade >= filters.minGrade) &&
      (filters.minPrice === null || price >= filters.minPrice) &&
      (filters.maxPrice === null || price <= filters.maxPrice) &&
      (!filters.buyNow || vehicle.buy_now_price !== null)
    )
  })
}

/**
 * How many matches the default Live status hides: the same filters over every status, less the
 * matches shown now. 0 when the buyer has chosen statuses, since then nothing is hidden by default.
 */
export function countHiddenByDefaultStatus(rows: readonly InventoryRow[], filters: Filters): number {
  if (!isDefaultStatus(filters.status)) return 0
  return filterVehicles(rows, { ...filters, status: [] }).length - filterVehicles(rows, filters).length
}

const STATUS_RANK: Record<AuctionStatus, number> = { live: 0, upcoming: 1, ended: 2 }

/**
 * Ending soonest uses fixed timestamps, not the ticking time remaining: live lots by end time,
 * then upcoming lots by start time, then ended lots most recently ended first.
 */
function compareEnding(a: InventoryRow, b: InventoryRow): number {
  const rank = STATUS_RANK[a.timing.status] - STATUS_RANK[b.timing.status]
  if (rank !== 0) return rank
  switch (a.timing.status) {
    case 'live':
      return a.timing.endsAt - b.timing.endsAt
    case 'upcoming':
      return a.timing.startsAt - b.timing.startsAt
    case 'ended':
      return b.timing.endsAt - a.timing.endsAt
  }
}

const COMPARATORS: Record<SortKey, (a: InventoryRow, b: InventoryRow) => number> = {
  ending: compareEnding,
  year: (a, b) => b.vehicle.year - a.vehicle.year,
  price_asc: (a, b) => displayPrice(a.state) - displayPrice(b.state),
  price_desc: (a, b) => displayPrice(b.state) - displayPrice(a.state),
  km: (a, b) => a.vehicle.odometer_km - b.vehicle.odometer_km,
  grade: (a, b) => b.vehicle.condition_grade - a.vehicle.condition_grade,
}

/** Returns a new array; ties fall back to lot number so the order is stable across renders. */
export function sortVehicles(rows: readonly InventoryRow[], sort: SortKey): InventoryRow[] {
  const compare = COMPARATORS[sort]
  return [...rows].sort((a, b) => compare(a, b) || a.vehicle.lot.localeCompare(b.vehicle.lot))
}

export interface Facets {
  makes: string[]
  provinces: string[]
}

export function getFacets(vehicles: readonly Vehicle[]): Facets {
  const distinct = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b))
  return {
    makes: distinct(vehicles.map((v) => v.make)),
    provinces: distinct(vehicles.map((v) => v.province)),
  }
}
