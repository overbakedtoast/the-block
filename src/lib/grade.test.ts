import { describe, expect, it } from 'vitest'
import { vehicles } from '../data/vehicles'
import { gradeBand, gradeDescription } from './grade'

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

describe('gradeDescription', () => {
  it('gives one sentence per band, switching at the band edges', () => {
    const good = gradeDescription(4.0)
    const fair = gradeDescription(3.0)
    const poor = gradeDescription(2.9)
    expect(new Set([good, fair, poor]).size).toBe(3)
    expect(gradeDescription(5.0)).toBe(good)
    expect(gradeDescription(3.9)).toBe(fair)
    expect(gradeDescription(1.2)).toBe(poor)
    for (const sentence of [good, fair, poor]) expect(sentence).toMatch(/^[A-Z][^.]*\.$/)
  })
})
