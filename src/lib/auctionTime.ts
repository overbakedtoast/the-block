import type { Vehicle } from '../types/vehicle'
import { clearBids, getAllBids, getAnchor, setAnchor, type AuctionAnchor, type KeyValueStore } from './storage'

export type AuctionStatus = 'upcoming' | 'live' | 'ended'

export const HOUR_MS = 60 * 60 * 1000
export const AUCTION_DURATION_MS = 72 * HOUR_MS
/**
 * The latest auction_start in the data is shifted to land this far after "now". The data starts
 * on the hour, so the extra 30 minutes keeps every start and end at least 30 minutes away from
 * the moment the anchor is created.
 */
export const LATEST_START_LEAD_MS = 24.5 * HOUR_MS
/** A stored anchor older than this is recomputed, so a returning visitor sees a fresh mix of lots. */
export const ANCHOR_TTL_MS = 24 * HOUR_MS

export interface AuctionTiming {
  status: AuctionStatus
  startsAt: number
  endsAt: number
  /** Until start when upcoming, until end when live, 0 when ended. */
  msRemaining: number
}

/**
 * auction_start has no timezone. It is read as UTC so every start parses to the same
 * instant in every browser timezone; only the gaps between starts matter, because
 * the offset shifts them all relative to now.
 */
export function parseAuctionStart(value: string): number {
  const ms = Date.parse(`${value}Z`)
  if (Number.isNaN(ms)) throw new Error(`Invalid auction_start: ${value}`)
  return ms
}

/** Offset that moves the latest start to now + LATEST_START_LEAD_MS. Returns 0 for an empty list. */
export function computeOffsetMs(vehicles: readonly Pick<Vehicle, 'auction_start'>[], nowMs: number): number {
  if (vehicles.length === 0) return 0
  const latestStart = Math.max(...vehicles.map((v) => parseAuctionStart(v.auction_start)))
  return nowMs + LATEST_START_LEAD_MS - latestStart
}

export function normalizedStart(vehicle: Pick<Vehicle, 'auction_start'>, offsetMs: number): number {
  return parseAuctionStart(vehicle.auction_start) + offsetMs
}

/** live while start <= now < start + duration. */
export function auctionStatus(startMs: number, nowMs: number): AuctionStatus {
  if (nowMs < startMs) return 'upcoming'
  if (nowMs < startMs + AUCTION_DURATION_MS) return 'live'
  return 'ended'
}

export function getAuctionTiming(
  vehicle: Pick<Vehicle, 'auction_start'>,
  offsetMs: number,
  nowMs: number,
): AuctionTiming {
  const startsAt = normalizedStart(vehicle, offsetMs)
  const end = startsAt + AUCTION_DURATION_MS
  const status = auctionStatus(startsAt, nowMs)
  const msRemaining = status === 'upcoming' ? startsAt - nowMs : status === 'live' ? end - nowMs : 0
  return { status, startsAt, endsAt: end, msRemaining }
}

export interface AnchorResult {
  anchor: AuctionAnchor
  /** False when a new anchor could not be persisted; the UI can warn that times may shift on reload. */
  saved: boolean
  /** True when a new anchor replaced the old one and the buyer's existing bids were cleared with it. */
  cleared: boolean
}

/**
 * Reuses the stored anchor while it is younger than ANCHOR_TTL_MS. Otherwise computes a new one and,
 * because every auction restarts with it, clears the buyer's bids before saving it.
 */
export function getOrCreateAnchor(
  store: KeyValueStore,
  vehicles: readonly Pick<Vehicle, 'auction_start'>[],
  nowMs: number,
): AnchorResult {
  const stored = getAnchor(store)
  if (stored) {
    const age = nowMs - stored.createdAt
    if (age >= 0 && age < ANCHOR_TTL_MS) return { anchor: stored, saved: true, cleared: false }
  }
  const anchor: AuctionAnchor = { offsetMs: computeOffsetMs(vehicles, nowMs), createdAt: nowMs }
  const hadBids = getAllBids(store).length > 0
  // Never save a new anchor over bids that belong to the previous one.
  const bidsCleared = clearBids(store)
  const saved = bidsCleared && setAnchor(anchor, store)
  return { anchor, saved, cleared: hadBids && bidsCleared }
}

/**
 * True when another tab has stored a different anchor than the one this page loaded, so this page's
 * auction times are stale. A missing anchor is not treated as moved.
 */
export function anchorMoved(stored: AuctionAnchor | null, offsetMs: number): boolean {
  return stored !== null && stored.offsetMs !== offsetMs
}
