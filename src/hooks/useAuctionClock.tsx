import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { vehicles } from '../data/vehicles'
import { getOrCreateAnchor } from '../lib/auctionTime'
import { getDefaultStore } from '../lib/storage'

interface AuctionClock {
  /** Shifts every auction_start into the present; stable until the stored anchor expires. */
  offsetMs: number
  /** Current time in epoch ms, updated every second. */
  now: number
}

const AuctionClockContext = createContext<AuctionClock | null>(null)

const TICK_MS = 1000

export function AuctionClockProvider({ children }: { children: ReactNode }) {
  // Read (or create) the stored anchor once per page load.
  const [offsetMs] = useState(() => getOrCreateAnchor(getDefaultStore(), vehicles, Date.now()).anchor.offsetMs)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), TICK_MS)
    return () => window.clearInterval(id)
  }, [])

  return <AuctionClockContext.Provider value={{ offsetMs, now }}>{children}</AuctionClockContext.Provider>
}

// Exported beside its provider on purpose; the hook and provider only make sense together.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuctionClock(): AuctionClock {
  const clock = useContext(AuctionClockContext)
  if (!clock) throw new Error('useAuctionClock must be used inside AuctionClockProvider')
  return clock
}
