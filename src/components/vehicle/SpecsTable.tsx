import { formatKm } from '../../lib/format'
import type { Vehicle } from '../../types/vehicle'
import './SpecsTable.css'

/** "gasoline" -> "Gasoline"; values already capitalized ("CVT", "AWD", "SUV") are unchanged. */
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

export default function SpecsTable({ vehicle }: { vehicle: Vehicle }) {
  const specs: [label: string, value: string][] = [
    ['Engine', vehicle.engine],
    ['Transmission', capitalize(vehicle.transmission)],
    ['Drivetrain', vehicle.drivetrain],
    ['Fuel type', capitalize(vehicle.fuel_type)],
    ['Odometer', formatKm(vehicle.odometer_km)],
    ['Body style', capitalize(vehicle.body_style)],
    ['Exterior colour', vehicle.exterior_color],
    ['Interior colour', vehicle.interior_color],
  ]
  return (
    <section className="detail-section" aria-labelledby="specs-heading">
      <h2 id="specs-heading" className="detail-section__title">
        Specifications
      </h2>
      <dl className="specs">
        {specs.map(([label, value]) => (
          <div key={label} className="specs__row">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
