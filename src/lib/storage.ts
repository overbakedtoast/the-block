/** Minimal key-value contract so localStorage can be swapped for another backend (or an API) later. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Time-normalization anchor; see auctionTime.ts. Both values are epoch milliseconds. */
export interface AuctionAnchor {
  offsetMs: number
  createdAt: number
}

/** A bid, or a Buy Now purchase (whose amount is the Buy Now price). */
export type BidKind = 'bid' | 'buy_now'

export interface BidRecord {
  vehicleId: string
  amount: number
  /** ISO 8601 timestamp. */
  placedAt: string
  /** Absent means 'bid', so records stored before Buy Now existed stay valid. */
  kind?: BidKind
}

export const KEY_PREFIX = 'theblock:v1:'
const ANCHOR_KEY = `${KEY_PREFIX}anchor`
const BIDS_KEY = `${KEY_PREFIX}bids`

export function createMemoryStore(): KeyValueStore {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
  }
}

/** localStorage when it is present and writable (private mode or a blocked origin can throw), else in-memory. */
export function createDefaultStore(): KeyValueStore {
  try {
    const ls = window.localStorage
    const probe = `${KEY_PREFIX}probe`
    ls.setItem(probe, '1')
    ls.removeItem(probe)
    return ls
  } catch {
    return createMemoryStore()
  }
}

let defaultStore: KeyValueStore | undefined

export function getDefaultStore(): KeyValueStore {
  defaultStore ??= createDefaultStore()
  return defaultStore
}

/** False when the store is the in-memory fallback, so bids will not survive a reload. */
export function isPersistent(store: KeyValueStore = getDefaultStore()): boolean {
  try {
    return store === window.localStorage
  } catch {
    return false
  }
}

export function readJSON<T>(key: string, fallback: T, store: KeyValueStore = getDefaultStore()): T {
  try {
    const raw = store.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

/** Returns false when the write failed (e.g. quota exceeded). */
export function writeJSON(key: string, value: unknown, store: KeyValueStore = getDefaultStore()): boolean {
  try {
    store.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

function isAnchor(value: unknown): value is AuctionAnchor {
  if (typeof value !== 'object' || value === null) return false
  const { offsetMs, createdAt } = value as Record<string, unknown>
  return Number.isFinite(offsetMs) && Number.isFinite(createdAt)
}

function isBidRecord(value: unknown): value is BidRecord {
  if (typeof value !== 'object' || value === null) return false
  const { vehicleId, amount, placedAt, kind } = value as Record<string, unknown>
  return (
    typeof vehicleId === 'string' &&
    Number.isFinite(amount) &&
    typeof placedAt === 'string' &&
    Number.isFinite(Date.parse(placedAt)) &&
    (kind === undefined || kind === 'bid' || kind === 'buy_now')
  )
}

/** The stored anchor, or null when missing or malformed. */
export function getAnchor(store: KeyValueStore = getDefaultStore()): AuctionAnchor | null {
  const value = readJSON<unknown>(ANCHOR_KEY, null, store)
  return isAnchor(value) ? value : null
}

export function setAnchor(anchor: AuctionAnchor, store: KeyValueStore = getDefaultStore()): boolean {
  return writeJSON(ANCHOR_KEY, anchor, store)
}

/** Every bid the buyer has placed, oldest first. Malformed entries are dropped. */
export function getAllBids(store: KeyValueStore = getDefaultStore()): BidRecord[] {
  const value = readJSON<unknown>(BIDS_KEY, [], store)
  return Array.isArray(value) ? value.filter(isBidRecord) : []
}

export function getBidHistory(vehicleId: string, store: KeyValueStore = getDefaultStore()): BidRecord[] {
  return getAllBids(store).filter((bid) => bid.vehicleId === vehicleId)
}

/**
 * Appends to the stored array as-is, so entries this version does not recognise survive.
 * Returns false and writes nothing when the stored value cannot be read as an array.
 */
export function addBid(record: BidRecord, store: KeyValueStore = getDefaultStore()): boolean {
  let existing: unknown = []
  try {
    const raw = store.getItem(BIDS_KEY)
    if (raw !== null) existing = JSON.parse(raw)
  } catch {
    return false
  }
  if (!Array.isArray(existing)) return false
  return writeJSON(BIDS_KEY, [...existing, record], store)
}

function removeKeys(keys: string[], store: KeyValueStore): boolean {
  try {
    for (const key of keys) store.removeItem(key)
    return true
  } catch {
    return false
  }
}

/** Forget the buyer's bids. Returns false when the store failed. */
export function clearBids(store: KeyValueStore = getDefaultStore()): boolean {
  return removeKeys([BIDS_KEY], store)
}

/** "Reset demo": forget the time anchor and the buyer's bids. Returns false when the store failed. */
export function clearDemoData(store: KeyValueStore = getDefaultStore()): boolean {
  return removeKeys([ANCHOR_KEY, BIDS_KEY], store)
}

const FILTERS_HIDDEN_KEY = `${KEY_PREFIX}ui:filtersHidden`

/** The buyer's desktop choice to hide the filter sidebar. False when unset or unreadable; never throws. */
export function getFiltersHidden(store: KeyValueStore = getDefaultStore()): boolean {
  return readJSON<unknown>(FILTERS_HIDDEN_KEY, false, store) === true
}

/** Remembers the desktop sidebar choice. Returns false when the write failed; never throws. */
export function setFiltersHidden(hidden: boolean, store: KeyValueStore = getDefaultStore()): boolean {
  return writeJSON(FILTERS_HIDDEN_KEY, hidden, store)
}
