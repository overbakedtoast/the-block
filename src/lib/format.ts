import type { Vehicle } from '../types/vehicle'

const cadFormatter = new Intl.NumberFormat('en-CA', {
  style: 'currency',
  currency: 'CAD',
  maximumFractionDigits: 0,
})

const kmFormatter = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 })

/** Whole-dollar CAD amount, e.g. "$21,500". */
export function formatCAD(amount: number): string {
  return cadFormatter.format(amount)
}

/** Odometer reading, e.g. "47,731 km". */
export function formatKm(km: number): string {
  return `${kmFormatter.format(km)} km`
}

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Two most significant units, e.g. "2d 3h", "5h 12m", "12m 30s", "45s". Negative clamps to "0s". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / SECOND)) * SECOND
  const days = Math.floor(total / DAY)
  const hours = Math.floor((total % DAY) / HOUR)
  const minutes = Math.floor((total % HOUR) / MINUTE)
  const seconds = Math.floor((total % MINUTE) / SECOND)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

/** Condition grade out of 5, e.g. "3.8 / 5". */
export function formatGrade(grade: number): string {
  return `${grade.toFixed(1)} / 5`
}

/** Display name, e.g. "2025 Mazda CX-5 GT". */
export function vehicleName(vehicle: Pick<Vehicle, 'year' | 'make' | 'model' | 'trim'>): string {
  return `${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.trim}`
}

/** Date and time in en-CA, e.g. "Dec 8, 2026, 3:30 p.m.". timeZone defaults to the browser's. */
export function formatDateTime(value: string | number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value))
}
