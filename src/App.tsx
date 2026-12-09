import { useState } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuctionClockProvider, useAuctionClock } from './hooks/useAuctionClock'
import InventoryPage from './pages/InventoryPage'
import NotFound from './pages/NotFound'
import VehicleDetailPage from './pages/VehicleDetailPage'
import './App.css'

/** Shown once per page load when renewing the 24-hour time anchor cleared the buyer's bids. */
function RestartNotice() {
  const { bidsCleared } = useAuctionClock()
  const [dismissed, setDismissed] = useState(false)
  if (!bidsCleared || dismissed) return null
  return (
    <div className="restart-notice" role="status">
      <p className="restart-notice__text">Auctions restarted; your earlier bids and purchases were cleared.</p>
      <button type="button" className="button restart-notice__dismiss" onClick={() => setDismissed(true)}>
        Dismiss
      </button>
    </div>
  )
}

export default function App() {
  return (
    // Router transitions off: URL updates apply synchronously, so the URL-controlled search box
    // never drops a keystroke or jumps its caret.
    <BrowserRouter useTransitions={false}>
      <AuctionClockProvider>
        <header className="site-header">
          <div className="site-header__inner">
            <Link to="/" className="site-header__brand">
              The Block
            </Link>
            <span className="site-header__tagline">Dealer vehicle auctions</span>
          </div>
        </header>
        <RestartNotice />
        <Routes>
          <Route path="/" element={<InventoryPage />} />
          <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuctionClockProvider>
    </BrowserRouter>
  )
}
