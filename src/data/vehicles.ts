import data from '../../data/vehicles.json'
import type { Vehicle } from '../types/vehicle'

// JSON imports widen string literals to `string`; the cast narrows them to the
// unions in Vehicle. src/data/vehicles.test.ts checks the data against them.
export const vehicles: Vehicle[] = data as Vehicle[]

export function getVehicleById(id: string): Vehicle | undefined {
  return vehicles.find((v) => v.id === id)
}
