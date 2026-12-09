import { useId, useMemo, useState, type FormEvent } from 'react'
import { useAuctionClock } from '../hooks/useAuctionClock'
import { getAuctionTiming } from '../lib/auctionTime'
import {
  canBuyNow,
  hasBidRoom,
  incrementFor,
  minNextBid,
  parseBidInput,
  quickBids,
  reserveStatus,
  validateBid,
} from '../lib/bidding'
import { formatCAD, formatCountdown, formatDateTime, vehicleName } from '../lib/format'
import { buyerStanding, deriveAuctionState, displayPrice, type BuyerStanding } from '../lib/inventory'
import { addBid, getAllBids, isPersistent, type BidKind } from '../lib/storage'
import type { Vehicle } from '../types/vehicle'
import ConfirmDialog from './ConfirmDialog'
import ReserveChip from './ReserveChip'
import StatusChip from './StatusChip'
import './BidPanel.css'

interface Pending {
  kind: BidKind
  amount: number
}

const STANDING_TEXT: Record<Exclude<BuyerStanding, 'none' | 'purchased'>, string> = {
  high_bidder: "You're the high bidder",
  won: 'You won this auction',
  ended_reserve_not_met: 'Auction ended. Reserve not met; the seller may contact you',
}

/**
 * Bidding for one vehicle. Reads the clock itself, so only the panel, not the whole page, re-renders
 * on each tick. The buyer's bids are React state, re-read from storage after every write; the
 * rules (minimum, validation, Buy Now, standing) all come from src/lib.
 */
export default function BidPanel({ vehicle }: { vehicle: Vehicle }) {
  const { offsetMs, now } = useAuctionClock()
  const { status, startsAt, endsAt } = getAuctionTiming(vehicle, offsetMs, now)
  const [myBids, setMyBids] = useState(() => getAllBids())
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const inputId = useId()
  const errorId = useId()

  const state = useMemo(() => deriveAuctionState(vehicle, myBids), [vehicle, myBids])
  const history = useMemo(() => myBids.filter((bid) => bid.vehicleId === vehicle.id).reverse(), [vehicle.id, myBids])
  const standing = buyerStanding(vehicle, myBids, status)
  const hasBids = state.current_bid !== null
  const min = minNextBid(state)
  const name = vehicleName(vehicle)
  const biddingOpen = status === 'live' && !state.purchased
  const buyNowOpen = canBuyNow(state, status)

  const priceLabel = state.purchased || status === 'ended' ? (hasBids ? 'Final price' : 'Starting bid') : hasBids ? 'Current bid' : 'Starting bid'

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

  // Re-checks against this render's clock: the auction can end, or Buy Now lapse, while the dialog is open.
  const onConfirm = () => {
    if (!pending) return
    setPending(null)
    if (pending.kind === 'bid') {
      const result = validateBid(pending.amount, { state, status })
      if (!result.ok) {
        setActionError(result.message)
        return
      }
    } else if (!canBuyNow(state, status)) {
      setActionError('Buy Now is no longer available for this vehicle.')
      return
    }
    const saved = addBid({
      vehicleId: vehicle.id,
      amount: pending.amount,
      placedAt: new Date(now).toISOString(),
      kind: pending.kind,
    })
    if (!saved) {
      setActionError("Couldn't save your bid, try again.")
      return
    }
    setMyBids(getAllBids())
    setInput('')
    setInputError(null)
    setAnnouncement(
      pending.kind === 'bid'
        ? `Bid placed: ${formatCAD(pending.amount)}`
        : `You bought this vehicle for ${formatCAD(pending.amount)}`,
    )
  }

  return (
    <section className="bid-panel" aria-labelledby="auction-heading">
      <h2 id="auction-heading" className="visually-hidden">
        Auction
      </h2>
      <StatusChip startsAt={startsAt} endsAt={endsAt} />

      <div className="bid-panel__price">
        <span className="bid-panel__label">{priceLabel}</span>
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

      {buyNowOpen && state.buy_now_price !== null && (
        <div className="bid-panel__buy-now">
          <p>
            Buy Now <strong>{formatCAD(state.buy_now_price)}</strong>
          </p>
          <button
            type="button"
            className="button bid-panel__buy-now-button"
            onClick={() => open({ kind: 'buy_now', amount: state.buy_now_price! })}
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
              : `Buy now for ${formatCAD(pending.amount)} CAD? This ends the auction for you.`
          }
          onConfirm={onConfirm}
          onCancel={() => setPending(null)}
        />
      )}
    </section>
  )
}
