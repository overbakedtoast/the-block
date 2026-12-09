import './EmptyState.css'

export default function EmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div className="empty-state">
      <h2>No vehicles match your search</h2>
      <p>Try different keywords or remove some filters.</p>
      <button type="button" className="button button--primary" onClick={onClear}>
        Clear filters
      </button>
    </div>
  )
}
