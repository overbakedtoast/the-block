export type GradeBand = 'good' | 'fair' | 'poor'

/** Colour band for a condition grade out of 5: 4.0 and up good, 3.0 and up fair, below that poor. */
export function gradeBand(grade: number): GradeBand {
  if (grade >= 4) return 'good'
  if (grade >= 3) return 'fair'
  return 'poor'
}

const DESCRIPTIONS: Record<GradeBand, string> = {
  good: 'Well kept, with only light wear for its age.',
  fair: 'Normal wear; expect some cosmetic or minor mechanical items.',
  poor: 'Heavy wear or damage; review the report closely before bidding.',
}

/** One plain-language sentence for the grade's band. */
export function gradeDescription(grade: number): string {
  return DESCRIPTIONS[gradeBand(grade)]
}
