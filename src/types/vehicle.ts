export const TITLE_STATUSES = ['clean', 'rebuilt', 'salvage'] as const
export const BODY_STYLES = ['SUV', 'sedan', 'truck', 'hatchback', 'coupe'] as const
export const FUEL_TYPES = ['gasoline', 'hybrid', 'electric', 'diesel'] as const
export const TRANSMISSIONS = ['automatic', 'manual', 'CVT', 'single-speed'] as const
export const DRIVETRAINS = ['FWD', 'AWD', '4WD', 'RWD'] as const

export type TitleStatus = (typeof TITLE_STATUSES)[number]
export type BodyStyle = (typeof BODY_STYLES)[number]
export type FuelType = (typeof FUEL_TYPES)[number]
export type Transmission = (typeof TRANSMISSIONS)[number]
export type Drivetrain = (typeof DRIVETRAINS)[number]

/** One vehicle as it appears in data/vehicles.json. Prices are whole CAD dollars. */
export interface Vehicle {
  id: string
  vin: string
  year: number
  make: string
  model: string
  trim: string
  body_style: BodyStyle
  exterior_color: string
  interior_color: string
  engine: string
  transmission: Transmission
  drivetrain: Drivetrain
  odometer_km: number
  fuel_type: FuelType
  condition_grade: number
  condition_report: string
  damage_notes: string[]
  title_status: TitleStatus
  province: string
  city: string
  /** ISO local date-time with no timezone, e.g. "2026-04-05T14:00:00". */
  auction_start: string
  starting_bid: number
  reserve_price: number | null
  buy_now_price: number | null
  images: string[]
  selling_dealership: string
  lot: string
  current_bid: number | null
  bid_count: number
}
