import { ELLIPSIS, pageNumbers } from '../../lib/pagination'
import './Pagination.css'

interface PaginationProps {
  page: number
  totalPages: number
  onChange: (page: number) => void
}

/**
 * Previous, page numbers and Next. Phones show "Page 2 of 9" in place of the numbers, so the row
 * never overflows. Not rendered when everything fits on one page.
 */
export default function Pagination({ page, totalPages, onChange }: PaginationProps) {
  if (totalPages <= 1) return null
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="button pagination__step"
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>
      <p className="pagination__status">
        Page {page} of {totalPages}
      </p>
      <ol className="pagination__pages">
        {pageNumbers(page, totalPages).map((n, index) =>
          n === ELLIPSIS ? (
            <li key={`gap-${index}`} className="pagination__gap" aria-hidden="true">
              {ELLIPSIS}
            </li>
          ) : (
            <li key={n}>
              <button
                type="button"
                className="button pagination__page"
                aria-label={`Page ${n}`}
                aria-current={n === page ? 'page' : undefined}
                onClick={() => n !== page && onChange(n)}
              >
                {n}
              </button>
            </li>
          ),
        )}
      </ol>
      <button
        type="button"
        className="button pagination__step"
        disabled={page === totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  )
}
