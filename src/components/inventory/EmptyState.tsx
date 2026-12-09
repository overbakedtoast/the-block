import './EmptyState.css'

interface EmptyStateProps {
  onClear: () => void
  /** Matches the default Live view hides. Above 0, the empty state offers to search every auction. */
  hiddenCount?: number
  /** True when a search or panel filter is applied; false when only the Live default is. */
  narrowed?: boolean
  onSearchAll?: () => void
}

function hiddenMessage(count: number, narrowed: boolean): { heading: string; detail: string } {
  if (narrowed) {
    return {
      heading: 'No live auctions match your search',
      detail:
        count === 1
          ? '1 vehicle matches in an upcoming or ended auction.'
          : `${count} vehicles match in upcoming or ended auctions.`,
    }
  }
  return {
    heading: 'No live auctions right now',
    detail:
      count === 1
        ? '1 vehicle is in an upcoming or ended auction.'
        : `${count} vehicles are in upcoming or ended auctions.`,
  }
}

export default function EmptyState({ onClear, hiddenCount = 0, narrowed = true, onSearchAll }: EmptyStateProps) {
  const offerAll = hiddenCount > 0 && onSearchAll !== undefined
  const { heading, detail } = offerAll
    ? hiddenMessage(hiddenCount, narrowed)
    : { heading: 'No vehicles match your search', detail: 'Try different keywords or remove some filters.' }

  return (
    <div className="empty-state">
      <h2>{heading}</h2>
      <p>{detail}</p>
      <div className="empty-state__actions">
        {offerAll && (
          <button type="button" className="button button--primary" onClick={onSearchAll}>
            Search all auctions
          </button>
        )}
        {/* With nothing but the Live default applied, Clear filters would change nothing. */}
        {(!offerAll || narrowed) && (
          <button type="button" className={`button${offerAll ? '' : ' button--primary'}`} onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  )
}
