import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAuctionClock } from '../../hooks/useAuctionClock'
import { anchorMoved, getAuctionTiming } from '../../lib/auctionTime'
import {
  canBuyNow,
  hasBidRoom,
  incrementFor,
  minNextBid,
  parseBidInput,
  priceLabel,
  quickBids,
  reserveStatus,
  validateBid,
  validateBuyNow,
} from '../../lib/bidding'
import { formatCAD, formatCountdown, formatDateTime, vehicleName } from '../../lib/format'
import { buyerStanding, deriveAuctionState, displayPrice, type BuyerStanding } from '../../lib/inventory'
import { addBid, getAllBids, getAnchor, isPersistent, type BidKind, type BidRecord } from '../../lib/storage'
import type { Vehicle } from '../../types/vehicle'
import ConfirmDialog from '../ui/ConfirmDialog'
import ReserveChip from '../ui/ReserveChip'
import StatusChip from '../ui/StatusChip'
import './BidPanel.css'

interface Pending {
  kind: BidKind
  amount: number
}

interface BidPanelProps {
  vehicle: Vehicle
  /** Every bid the buyer has stored, as last read from storage. */
  myBids: BidRecord[]
  /** Called with a fresh read of storage after every check or write. */
  onBidsChange: (bids: BidRecord[]) => void
}

/** id of the panel's section; the mobile bid bar scrolls to and focuses it. */
export const BID_PANEL_ID = 'bid-panel'

const STANDING_TEXT: Record<Exclude<BuyerStanding, 'none' | 'purchased'>, string> = {
  high_bidder: "You're the high bidder",
  won: 'You won this auction',
  ended_reserve_not_met: 'Auction ended. Reserve not met; the seller may contact you',
}

const SAVE_FAILED: Record<BidKind, string> = {
  bid: "Couldn't save your bid. Your browser storage may be full or unavailable.",
  buy_now: "Couldn't save your purchase. Your browser storage may be full or unavailable.",
}

/**
 * Bidding for one vehicle. Reads the clock itself, so only the panel, not the whole page, re-renders
 * on each tick. The rules (minimum, validation, Buy Now, standing, labels) all come from src/lib.
 */
export default function BidPanel({ vehicle, myBids, onBidsChange }: BidPanelProps) {
  const { offsetMs, now } = useAuctionClock()
  const { status, startsAt, endsAt } = getAuctionTiming(vehicle, offsetMs, now)
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // Focus lands here when the dialog closes and the button that opened it is gone.
  const panelRef = useRef<HTMLElement>(null)
  const inputId = useId()
  const errorId = useId()

  const state = useMemo(() => deriveAuctionState(vehicle, myBids), [vehicle, myBids])
  const history = useMemo(() => myBids.filter((bid) => bid.vehicleId === vehicle.id).reverse(), [vehicle.id, myBids])
  const standing = buyerStanding(vehicle, myBids, status)
  const min = minNextBid(state)
  const name = vehicleName(vehicle)
  const buyNowPrice = state.buy_now_price
  const biddingOpen = status === 'live' && !state.purchased
  const buyNowOpen = canBuyNow(state, status)

  const open = (next: Pending) => {
    setActionError(null)
    setPending(next)
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = parseBidInput(input)
    const result = validateBid(amount, { state, status })
    if (!result.ok) {
      setInputError(result.message)
      return
    }
    open({ kind: 'bid', amount })
  }

  // Checks again at the moment of Confirm, against storage as it is now: the auction can end, Buy Now
  // lapse, or another tab bid, buy or restart the auctions while the dialog is open.
  const onConfirm = () => {
    if (!pending) return
    setPending(null)
    if (anchorMoved(getAnchor(), offsetMs)) {
      setActionError('Auction times were reset in another tab. Reload the page to continue.')
      return
    }
    // The one place a component reads the time directly: the clock's last tick can be up to 1s old.
    const at = Date.now()
    const freshStatus = getAuctionTiming(vehicle, offsetMs, at).status
    const freshBids = getAllBids()
    onBidsChange(freshBids)
    const fresh = deriveAuctionState(vehicle, freshBids)
    const result =
      pending.kind === 'bid'
        ? validateBid(pending.amount, { state: fresh, status: freshStatus })
        : validateBuyNow(fresh, freshStatus)
    if (!result.ok) {
      setActionError(result.message)
      return
    }
    const saved = addBid({
      vehicleId: vehicle.id,
      amount: pending.amount,
      placedAt: new Date(at).toISOString(),
      kind: pending.kind,
    })
    if (!saved) {
      setActionError(SAVE_FAILED[pending.kind])
      return
    }
    onBidsChange(getAllBids())
    setInput('')
    setInputError(null)
    setAnnouncement(
      pending.kind === 'bid'
        ? `Bid placed: ${formatCAD(pending.amount)}`
        : `You bought this vehicle for ${formatCAD(pending.amount)}`,
    )
  }

  return (
    <section ref={panelRef} id={BID_PANEL_ID} className="bid-panel" aria-labelledby="auction-heading" tabIndex={-1}>
      <h2 id="auction-heading" className="visually-hidden">
        Auction
      </h2>
      <StatusChip startsAt={startsAt} endsAt={endsAt} purchased={state.purchased} />

      <div className="bid-panel__price">
        <span className="bid-panel__label">{priceLabel(state, status)}</span>
        <span className="bid-panel__amount">{formatCAD(displayPrice(state))}</span>
        <span className="bid-panel__bids">
          {state.bid_count} {state.bid_count === 1 ? 'bid' : 'bids'}
        </span>
      </div>
      <ReserveChip status={reserveStatus(state.current_bid, state.reserve_price)} />

      {standing === 'purchased' ? (
        <p className="bid-panel__standing bid-panel__standing--success">
          You bought this vehicle for {formatCAD(displayPrice(state))}
        </p>
      ) : (
        standing !== 'none' && (
          <p
            className={`bid-panel__standing bid-panel__standing--${standing === 'ended_reserve_not_met' ? 'neutral' : 'success'}`}
          >
            {STANDING_TEXT[standing]}
          </p>
        )
      )}

      {actionError && (
        <p className="bid-panel__alert" role="alert">
          {actionError}
        </p>
      )}

      {status === 'upcoming' && <p className="bid-panel__note">Bidding opens in {formatCountdown(startsAt - now)}</p>}
      {status === 'upcoming' && buyNowPrice !== null && (
        <p className="bid-panel__note">Buy Now {formatCAD(buyNowPrice)} · available once bidding opens</p>
      )}

      {biddingOpen &&
        (hasBidRoom(state) ? (
          <>
            <dl className="bid-panel__facts">
              <div>
                <dt>Minimum bid</dt>
                <dd>{formatCAD(min)}</dd>
              </div>
              <div>
                <dt>Bid increment</dt>
                <dd>{formatCAD(incrementFor(min))}</dd>
              </div>
            </dl>

            <div className="bid-panel__quick" role="group" aria-label="Quick bids">
              {quickBids(state).map((amount, index) => (
                // Keyed by position so the focused button survives a bid that changes the amounts.
                <button
                  key={index}
                  type="button"
                  className="button bid-panel__quick-button"
                  onClick={() => open({ kind: 'bid', amount })}
                >
                  Bid {formatCAD(amount)}
                </button>
              ))}
            </div>

            <form className="bid-panel__form" onSubmit={onSubmit} noValidate>
              <label htmlFor={inputId} className="bid-panel__input-label">
                Your bid (CAD)
              </label>
              <div className="bid-panel__form-row">
                <input
                  id={inputId}
                  className="input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder={String(min)}
                  value={input}
                  aria-invalid={inputError !== null}
                  aria-describedby={inputError ? errorId : undefined}
                  onChange={(event) => {
                    setInput(event.target.value)
                    setInputError(null)
                  }}
                />
                <button type="submit" className="button button--primary">
                  Place bid
                </button>
              </div>
              {inputError && (
                <p id={errorId} className="bid-panel__error">
                  {inputError}
                </p>
              )}
            </form>
          </>
        ) : (
          <p className="bid-panel__note">Bids have reached the Buy Now price, so Buy Now is the only way to win this vehicle.</p>
        ))}

      {buyNowOpen && buyNowPrice !== null && (
        <div className="bid-panel__buy-now">
          <p>
            Buy Now <strong>{formatCAD(buyNowPrice)}</strong>
          </p>
          <button
            type="button"
            className="button bid-panel__buy-now-button"
            onClick={() => open({ kind: 'buy_now', amount: buyNowPrice })}
          >
            Buy now
          </button>
        </div>
      )}

      {!isPersistent() && <p className="bid-panel__note">Bids are saved for this session only.</p>}

      {history.length > 0 && (
        <div className="bid-panel__history">
          <h3 className="bid-panel__history-title">Your bids</h3>
          <ol className="bid-panel__history-list">
            {history.map((bid, index) => (
              <li key={`${bid.placedAt}-${index}`}>
                <span className="bid-panel__history-amount">
                  {formatCAD(bid.amount)}
                  {bid.kind === 'buy_now' && <span className="chip bid-panel__history-kind">Buy Now</span>}
                </span>
                <time dateTime={bid.placedAt}>{formatDateTime(bid.placedAt)}</time>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>

      {pending && (
        <ConfirmDialog
          title={pending.kind === 'bid' ? 'Confirm your bid' : 'Confirm Buy Now'}
          message={
            pending.kind === 'bid'
              ? `Place bid of ${formatCAD(pending.amount)} CAD on ${name}, Lot ${vehicle.lot}?`
              : `Buy ${name}, Lot ${vehicle.lot} now for ${formatCAD(pending.amount)} CAD? This ends the auction for you.`
          }
          onConfirm={onConfirm}
          onCancel={() => setPending(null)}
          fallbackFocus={panelRef}
        />
      )}
    </section>
  )
}
