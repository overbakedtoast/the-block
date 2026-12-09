import { Link, useParams } from 'react-router-dom'
import { getVehicleById } from '../data/vehicles'
import NotFound from './NotFound'

export default function VehicleDetailPage() {
  const { id = '' } = useParams()
  const vehicle = getVehicleById(id)
  if (!vehicle) return <NotFound />

  return (
    <main className="page">
      <Link to="/">Back to inventory</Link>
      <h1>
        {vehicle.year} {vehicle.make} {vehicle.model} {vehicle.trim}
      </h1>
      <p>Lot {vehicle.lot}</p>
    </main>
  )
}
