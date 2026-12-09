export type GradeBand = 'good' | 'fair' | 'poor'

/** Colour band for a condition grade out of 5: 4.0 and up good, 3.0 and up fair, below that poor. */
export function gradeBand(grade: number): GradeBand {
  if (grade >= 4) return 'good'
  if (grade >= 3) return 'fair'
  return 'poor'
}
