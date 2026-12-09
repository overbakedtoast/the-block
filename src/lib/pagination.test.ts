import { describe, expect, it } from 'vitest'
import { DEFAULT_PAGE_SIZE, ELLIPSIS, PAGE_SIZES, isPageSize, pageNumbers, paginate } from './pagination'

const rows = Array.from({ length: 200 }, (_, i) => i + 1)

describe('page sizes', () => {
  it('offers 12, 24 and 48, each filling rows of 2, 3 and 4 columns, with 24 the default', () => {
    expect(PAGE_SIZES).toEqual([12, 24, 48])
    expect(DEFAULT_PAGE_SIZE).toBe(24)
    for (const size of PAGE_SIZES) for (const columns of [2, 3, 4]) expect(size % columns).toBe(0)
    expect(isPageSize(48)).toBe(true)
    expect(isPageSize(13)).toBe(false)
  })
})

describe('paginate', () => {
  it('returns the requested page with 1-based start and end', () => {
    expect(paginate(rows, 2, 24)).toEqual({
      items: rows.slice(24, 48),
      page: 2,
      totalPages: 9,
      start: 25,
      end: 48,
      total: 200,
    })
  })

  it('shows a short last page', () => {
    const last = paginate(rows, 9, 24)
    expect(last.items).toEqual(rows.slice(192))
    expect([last.start, last.end]).toEqual([193, 200])
  })

  it('clamps a page past the end to the last page, and below 1 to the first', () => {
    expect(paginate(rows, 99, 48).page).toBe(5)
    expect(paginate(rows, 99, 48).items).toEqual(rows.slice(192))
    expect(paginate(rows, 0, 24).page).toBe(1)
    expect(paginate(rows, -3, 24).items).toEqual(rows.slice(0, 24))
  })

  it('has one empty page when there are no rows', () => {
    expect(paginate([], 3, 24)).toEqual({ items: [], page: 1, totalPages: 1, start: 0, end: 0, total: 0 })
  })

  it('fits rows that exactly fill the pages', () => {
    expect(paginate(rows.slice(0, 48), 2, 24)).toMatchObject({ totalPages: 2, start: 25, end: 48 })
  })
})

describe('pageNumbers', () => {
  it('shows the first, last and current page with its neighbours', () => {
    expect(pageNumbers(5, 9)).toEqual([1, ELLIPSIS, 4, 5, 6, ELLIPSIS, 9])
  })

  it('never uses an ellipsis to hide a single page', () => {
    expect(pageNumbers(4, 9)).toEqual([1, 2, 3, 4, 5, ELLIPSIS, 9])
    expect(pageNumbers(6, 9)).toEqual([1, ELLIPSIS, 5, 6, 7, 8, 9])
  })

  it('handles the ends', () => {
    expect(pageNumbers(1, 9)).toEqual([1, 2, ELLIPSIS, 9])
    expect(pageNumbers(9, 9)).toEqual([1, ELLIPSIS, 8, 9])
  })

  it('lists small totals in full', () => {
    expect(pageNumbers(1, 1)).toEqual([1])
    expect(pageNumbers(1, 2)).toEqual([1, 2])
    expect(pageNumbers(2, 5)).toEqual([1, 2, 3, 4, 5])
  })
})
