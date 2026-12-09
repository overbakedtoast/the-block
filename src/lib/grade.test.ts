import { describe, expect, it } from 'vitest'
import { vehicles } from '../data/vehicles'
import { gradeBand } from './grade'

describe('gradeBand', () => {
  it.each([
    [2.9, 'poor'],
    [3.0, 'fair'],
    [3.9, 'fair'],
    [4.0, 'good'],
  ] as const)('puts %s in the %s band', (grade, band) => {
    expect(gradeBand(grade)).toBe(band)
  })

  it('bands the exact 3.0 and 4.0 grades in the data at their lower edge', () => {
    const grades = new Set(vehicles.map((v) => v.condition_grade))
    expect(grades.has(3)).toBe(true)
    expect(grades.has(4)).toBe(true)
    expect(gradeBand(vehicles.find((v) => v.condition_grade === 3)!.condition_grade)).toBe('fair')
    expect(gradeBand(vehicles.find((v) => v.condition_grade === 4)!.condition_grade)).toBe('good')
  })
})
