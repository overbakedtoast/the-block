import { describe, expect, it } from 'vitest'
import { BODY_STYLES, DRIVETRAINS, FUEL_TYPES, TITLE_STATUSES, TRANSMISSIONS } from '../types/vehicle'
import { getVehicleById, vehicles } from './vehicles'

describe('vehicles data', () => {
  it('has 200 vehicles with unique ids and lots', () => {
    expect(vehicles).toHaveLength(200)
    expect(new Set(vehicles.map((v) => v.id)).size).toBe(200)
    expect(new Set(vehicles.map((v) => v.lot)).size).toBe(200)
  })

  it('only uses values allowed by the Vehicle unions', () => {
    for (const v of vehicles) {
      expect(TITLE_STATUSES).toContain(v.title_status)
      expect(BODY_STYLES).toContain(v.body_style)
      expect(FUEL_TYPES).toContain(v.fuel_type)
      expect(TRANSMISSIONS).toContain(v.transmission)
      expect(DRIVETRAINS).toContain(v.drivetrain)
    }
  })

  it('finds a vehicle by id', () => {
    expect(getVehicleById(vehicles[0].id)).toBe(vehicles[0])
    expect(getVehicleById('missing')).toBeUndefined()
  })
})
