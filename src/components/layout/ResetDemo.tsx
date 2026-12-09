import { useState } from 'react'
import { clearDemoData } from '../../lib/storage'
import ConfirmDialog from '../ui/ConfirmDialog'

interface ResetDemoProps {
  /** Injectable for tests; defaults to clearing the stored anchor and bids. */
  clear?: () => boolean
  /** Injectable for tests; a reload lets the clock provider create a fresh anchor. */
  reload?: () => void
}

/** "Reset demo" in the footer: clears the buyer's bids and the time anchor, then reloads the page. */
export default function ResetDemo({ clear = clearDemoData, reload = () => window.location.reload() }: ResetDemoProps) {
  const [confirming, setConfirming] = useState(false)
  const [failed, setFailed] = useState(false)

  const onConfirm = () => {
    setConfirming(false)
    if (clear()) reload()
    else setFailed(true)
  }

  return (
    <>
      <button
        type="button"
        className="site-footer__reset"
        onClick={() => {
          setFailed(false)
          setConfirming(true)
        }}
      >
        Reset demo
      </button>
      {failed && (
        <p className="site-footer__error" role="alert">
          Couldn't reset the demo. Your browser storage may be unavailable.
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title="Reset demo"
          message="Reset the demo? This clears your bids and purchases and restarts all auction times."
          onConfirm={onConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  )
}
