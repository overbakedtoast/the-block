import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { vehicles } from '../data/vehicles'
import { getOrCreateAnchor } from '../lib/auctionTime'
import { getDefaultStore } from '../lib/storage'

interface AuctionClock {
  /** Shifts every auction_start into the present; stable until the stored anchor expires. */
  offsetMs: number
  /** Current time in epoch ms, updated every second. */
  now: number
  /** True when this page load replaced an expired anchor and cleared the buyer's earlier bids. */
  bidsCleared: boolean
  /** False when this page load could not store its anchor, so times and bids will not survive a reload. */
  anchorSaved: boolean
}

const AuctionClockContext = createContext<AuctionClock | null>(null)

const TICK_MS = 1000

/**
 * Creation times of anchors that cleared bids when this page created them. Dev StrictMode runs the
 * state initializer twice and keeps the second run, which only reuses the new anchor, so the flag is
 * remembered by anchor rather than taken from that second result.
 */
const clearingAnchors = new Set<number>()

function loadAnchor() {
  const { anchor, saved, cleared } = getOrCreateAnchor(getDefaultStore(), vehicles, Date.now())
  if (cleared) clearingAnchors.add(anchor.createdAt)
  return { offsetMs: anchor.offsetMs, bidsCleared: clearingAnchors.has(anchor.createdAt), anchorSaved: saved }
}

export function AuctionClockProvider({ children }: { children: ReactNode }) {
  // Read (or create) the stored anchor once per page load.
  const [{ offsetMs, bidsCleared, anchorSaved }] = useState(loadAnchor)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(id)
  }, [])

  return <AuctionClockContext.Provider value={{ offsetMs, now, bidsCleared, anchorSaved }}>{children}</AuctionClockContext.Provider>
}

// Exported beside its provider on purpose; the hook and provider only make sense together.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuctionClock(): AuctionClock {
  const clock = useContext(AuctionClockContext)
  if (!clock) throw new Error('useAuctionClock must be used inside AuctionClockProvider')
  return clock
}
