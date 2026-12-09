import ResetDemo from './ResetDemo'
import './Footer.css'

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <p className="site-footer__text">Demo data · prices in CAD</p>
        <ResetDemo />
      </div>
    </footer>
  )
}
