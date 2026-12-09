import { describe, expect, it } from 'vitest'
import { formatCAD, formatCountdown, formatDateTime, formatGrade, formatKm, vehicleName } from './format'

describe('formatCAD', () => {
  it('formats whole dollars with a $ sign and grouping', () => {
    expect(formatCAD(21500)).toMatch(/^\$\s?21,500$/)
  })

  it('drops cents', () => {
    expect(formatCAD(999.4)).toMatch(/^\$\s?999$/)
  })
})

describe('formatKm', () => {
  it('groups thousands and appends km', () => {
    expect(formatKm(47731)).toBe('47,731 km')
    expect(formatKm(0)).toBe('0 km')
  })
})

describe('formatCountdown', () => {
  const s = 1000
  const m = 60 * s
  const h = 60 * m
  const d = 24 * h

  it.each([
    [2 * d + 3 * h + 59 * m, '2d 3h'],
    [5 * h + 12 * m + 30 * s, '5h 12m'],
    [12 * m + 30 * s + 999, '12m 30s'],
    [45 * s, '45s'],
    [999, '0s'],
    [0, '0s'],
    [-5000, '0s'],
  ])('%d ms -> %s', (ms, expected) => {
    expect(formatCountdown(ms)).toBe(expected)
  })
})

describe('formatGrade', () => {
  it('shows one decimal out of 5', () => {
    expect(formatGrade(3.8)).toBe('3.8 / 5')
    expect(formatGrade(4)).toBe('4.0 / 5')
  })
})

describe('vehicleName', () => {
  it('joins year, make, model and trim', () => {
    expect(vehicleName({ year: 2025, make: 'Mazda', model: 'CX-5', trim: 'GT' })).toBe('2025 Mazda CX-5 GT')
  })
})

describe('formatDateTime', () => {
  it('formats an ISO timestamp or epoch ms as an en-CA date and time', () => {
    const iso = '2026-12-08T15:30:00.000Z'
    expect(formatDateTime(iso, 'UTC')).toMatch(/^Dec 8, 2026, 3:30\sp\.m\.$/)
    expect(formatDateTime(Date.parse(iso), 'UTC')).toBe(formatDateTime(iso, 'UTC'))
  })
})
