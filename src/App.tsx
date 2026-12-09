import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuctionClockProvider } from './hooks/useAuctionClock'
import InventoryPage from './pages/InventoryPage'
import NotFound from './pages/NotFound'
import VehicleDetailPage from './pages/VehicleDetailPage'
import './App.css'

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
        <Routes>
          <Route path="/" element={<InventoryPage />} />
          <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuctionClockProvider>
    </BrowserRouter>
  )
}
