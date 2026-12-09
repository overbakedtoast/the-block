import type { MouseEvent } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Footer from './components/layout/Footer'
import RestartNotice from './components/layout/RestartNotice'
import RouteErrorBoundary from './components/layout/RouteErrorBoundary'
import StorageNotice from './components/layout/StorageNotice'
import { AuctionClockProvider } from './hooks/useAuctionClock'
import InventoryPage from './pages/InventoryPage'
import NotFound from './pages/NotFound'
import VehicleDetailPage from './pages/VehicleDetailPage'
import './App.css'

/** Moves focus to the page's <main id="main"> without adding #main to the URL. */
function skipToMain(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.getElementById('main')
  if (!main) return
  event.preventDefault()
  main.focus()
}

export default function App() {
  return (
    // Router transitions off: URL updates apply synchronously, so the URL-controlled search box
    // never drops a keystroke or jumps its caret.
    <BrowserRouter useTransitions={false}>
      <AuctionClockProvider>
        <a className="skip-link" href="#main" onClick={skipToMain}>
          Skip to main content
        </a>
        <header className="site-header">
          <div className="site-header__inner">
            <Link to="/" className="site-header__brand">
              The Block
            </Link>
            <span className="site-header__tagline">Dealer vehicle auctions</span>
          </div>
        </header>
        <RestartNotice />
        <StorageNotice />
        <RouteErrorBoundary>
          <Routes>
            <Route path="/" element={<InventoryPage />} />
            <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </RouteErrorBoundary>
        {/* Outside the error boundary, so Reset demo still works when a page fails to render. */}
        <Footer />
      </AuctionClockProvider>
    </BrowserRouter>
  )
}
