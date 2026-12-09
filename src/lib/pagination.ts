/** Page sizes divisible by 2, 3 and 4, so full pages fill every grid row on phone, tablet and desktop. */
export const PAGE_SIZES = [12, 24, 48] as const
export type PageSize = (typeof PAGE_SIZES)[number]
export const DEFAULT_PAGE_SIZE: PageSize = 24

export interface Page<T> {
  items: T[]
  /** The page shown, clamped to 1..totalPages. */
  page: number
  /** At least 1, so an empty list still has one (empty) page. */
  totalPages: number
  /** 1-based position of the first and last item shown, for "Showing 25–48 of 200"; 0 and 0 when empty. */
  start: number
  end: number
  total: number
}

export function isPageSize(value: number): value is PageSize {
  return (PAGE_SIZES as readonly number[]).includes(value)
}

/** One page of rows. A page past the end shows the last page; below 1 shows the first. */
export function paginate<T>(rows: readonly T[], page: number, perPage: number): Page<T> {
  const total = rows.length
  const totalPages = Math.max(1, Math.ceil(total / perPage))
  const current = Math.min(Math.max(1, Math.floor(page)), totalPages)
  const offset = (current - 1) * perPage
  const items = rows.slice(offset, offset + perPage)
  return {
    items,
    page: current,
    totalPages,
    start: items.length > 0 ? offset + 1 : 0,
    end: offset + items.length,
    total,
  }
}

export const ELLIPSIS = '…'

/**
 * Page numbers to show: the first and last pages, and the current page with one on each side. A gap
 * of exactly one page shows that page instead of an ellipsis, since "…" would hide nothing shorter.
 * E.g. current 5 of 9: [1, '…', 4, 5, 6, '…', 9].
 */
export function pageNumbers(current: number, total: number): Array<number | typeof ELLIPSIS> {
  const shown = [...new Set([1, current - 1, current, current + 1, total])]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b)
  const out: Array<number | typeof ELLIPSIS> = []
  for (const n of shown) {
    const previous = out[out.length - 1]
    if (typeof previous === 'number') {
      if (n - previous === 2) out.push(previous + 1)
      else if (n - previous > 2) out.push(ELLIPSIS)
    }
    out.push(n)
  }
  return out
}
