import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KEY_PREFIX,
  addBid,
  clearBids,
  clearDemoData,
  createDefaultStore,
  createMemoryStore,
  getAllBids,
  getAnchor,
  getBidHistory,
  getDefaultStore,
  getFiltersHidden,
  isPersistent,
  readJSON,
  setAnchor,
  setFiltersHidden,
  writeJSON,
  type KeyValueStore,
} from './storage'

const bid = (vehicleId: string, amount: number) => ({ vehicleId, amount, placedAt: '2026-12-08T15:30:00.000Z' })

describe('readJSON / writeJSON', () => {
  it('round-trips a value', () => {
    const store = createMemoryStore()
    expect(writeJSON('k', { a: 1 }, store)).toBe(true)
    expect(readJSON('k', null, store)).toEqual({ a: 1 })
  })

  it('returns the fallback for a missing key or corrupt JSON', () => {
    const store = createMemoryStore()
    expect(readJSON('missing', 'fallback', store)).toBe('fallback')
    store.setItem('bad', '{not json')
    expect(readJSON('bad', 'fallback', store)).toBe('fallback')
  })

  it('reports a failed write instead of throwing', () => {
    const full: KeyValueStore = {
      ...createMemoryStore(),
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(writeJSON('k', 1, full)).toBe(false)
  })
})

describe('anchor', () => {
  it('saves under the namespaced key and reads it back', () => {
    const store = createMemoryStore()
    setAnchor({ offsetMs: 5, createdAt: 10 }, store)
    expect(store.getItem(`${KEY_PREFIX}anchor`)).not.toBeNull()
    expect(getAnchor(store)).toEqual({ offsetMs: 5, createdAt: 10 })
  })

  it('treats missing, corrupt or malformed data as no anchor', () => {
    const store = createMemoryStore()
    expect(getAnchor(store)).toBeNull()
    store.setItem(`${KEY_PREFIX}anchor`, '{not json')
    expect(getAnchor(store)).toBeNull()
    store.setItem(`${KEY_PREFIX}anchor`, JSON.stringify({ offsetMs: 'x', createdAt: 1 }))
    expect(getAnchor(store)).toBeNull()
  })
})

describe('bids', () => {
  it('appends bids and filters history by vehicle', () => {
    const store = createMemoryStore()
    addBid(bid('a', 100), store)
    addBid(bid('b', 200), store)
    addBid(bid('a', 300), store)
    expect(getAllBids(store)).toHaveLength(3)
    expect(getBidHistory('a', store).map((b) => b.amount)).toEqual([100, 300])
    expect(getBidHistory('zzz', store)).toEqual([])
  })

  it('returns no bids for corrupt JSON and drops malformed entries', () => {
    const store = createMemoryStore()
    store.setItem(`${KEY_PREFIX}bids`, '[{oops')
    expect(getAllBids(store)).toEqual([])
    store.setItem(`${KEY_PREFIX}bids`, JSON.stringify([bid('a', 100), { vehicleId: 'a' }, null]))
    expect(getAllBids(store)).toEqual([bid('a', 100)])
  })

  it('refuses to add a bid over history it cannot read, leaving it untouched', () => {
    const store = createMemoryStore()
    for (const raw of ['[{oops', '{"not":"an array"}']) {
      store.setItem(`${KEY_PREFIX}bids`, raw)
      expect(addBid(bid('a', 100), store)).toBe(false)
      expect(store.getItem(`${KEY_PREFIX}bids`)).toBe(raw)
    }
  })

  it('keeps records with kind bid or buy_now, or none, and drops an unknown kind', () => {
    const store = createMemoryStore()
    const legacy = bid('a', 100)
    const tagged = { ...bid('a', 200), kind: 'bid' }
    const bought = { ...bid('a', 300), kind: 'buy_now' }
    store.setItem(`${KEY_PREFIX}bids`, JSON.stringify([legacy, tagged, bought, { ...bid('a', 400), kind: 'offer' }]))
    expect(getAllBids(store)).toEqual([legacy, tagged, bought])
  })

  it('drops a record whose placedAt is not a date', () => {
    const store = createMemoryStore()
    store.setItem(`${KEY_PREFIX}bids`, JSON.stringify([{ ...bid('a', 100), placedAt: 'yesterday' }, bid('a', 200)]))
    expect(getAllBids(store)).toEqual([bid('a', 200)])
  })

  it('keeps unrecognised entries when appending', () => {
    const store = createMemoryStore()
    const unknown = { vehicleId: 'a', amount: 100, note: 'from a newer version' }
    store.setItem(`${KEY_PREFIX}bids`, JSON.stringify([unknown]))
    expect(addBid(bid('b', 200), store)).toBe(true)
    expect(JSON.parse(store.getItem(`${KEY_PREFIX}bids`)!)).toEqual([unknown, bid('b', 200)])
    expect(getAllBids(store)).toEqual([bid('b', 200)])
  })

  it('clearBids removes only the bids', () => {
    const store = createMemoryStore()
    setAnchor({ offsetMs: 1, createdAt: 2 }, store)
    addBid(bid('a', 100), store)
    expect(clearBids(store)).toBe(true)
    expect(getAllBids(store)).toEqual([])
    expect(getAnchor(store)).toEqual({ offsetMs: 1, createdAt: 2 })
  })
})

describe('clearDemoData', () => {
  it('removes the anchor and bids but leaves other keys', () => {
    const store = createMemoryStore()
    setAnchor({ offsetMs: 1, createdAt: 2 }, store)
    addBid(bid('a', 100), store)
    store.setItem('other', 'keep')
    expect(clearDemoData(store)).toBe(true)
    expect(getAnchor(store)).toBeNull()
    expect(getAllBids(store)).toEqual([])
    expect(store.getItem('other')).toBe('keep')
  })
})

describe('clearDemoData failure', () => {
  it('reports a failed removal instead of throwing', () => {
    const broken: KeyValueStore = {
      ...createMemoryStore(),
      removeItem: () => {
        throw new Error('SecurityError')
      },
    }
    expect(clearDemoData(broken)).toBe(false)
  })
})

describe('getDefaultStore', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses localStorage when it is available', () => {
    expect(getDefaultStore()).toBe(window.localStorage)
    expect(isPersistent()).toBe(true)
  })

  it('falls back to a working in-memory store when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const store = createDefaultStore()
    expect(store).not.toBe(window.localStorage)
    expect(isPersistent(store)).toBe(false)
    store.setItem('k', 'v')
    expect(store.getItem('k')).toBe('v')
  })
})

describe('filter sidebar preference', () => {
  it('defaults to shown and remembers the choice under the app prefix', () => {
    const store = createMemoryStore()
    expect(getFiltersHidden(store)).toBe(false)
    expect(setFiltersHidden(true, store)).toBe(true)
    expect(getFiltersHidden(store)).toBe(true)
    expect(store.getItem(`${KEY_PREFIX}ui:filtersHidden`)).toBe('true')
    expect(setFiltersHidden(false, store)).toBe(true)
    expect(getFiltersHidden(store)).toBe(false)
  })

  it('reads anything but true as shown', () => {
    const store = createMemoryStore()
    for (const raw of ['"true"', '1', 'not json', '{}']) {
      store.setItem(`${KEY_PREFIX}ui:filtersHidden`, raw)
      expect(getFiltersHidden(store)).toBe(false)
    }
  })

  it('never throws when the store fails', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
    }
    expect(getFiltersHidden(broken)).toBe(false)
    expect(setFiltersHidden(true, broken)).toBe(false)
  })

  it('is kept by Reset demo, which clears only bids and auction times', () => {
    const store = createMemoryStore()
    setFiltersHidden(true, store)
    clearDemoData(store)
    expect(getFiltersHidden(store)).toBe(true)
  })
})
