import { vehicles } from '../data/vehicles'

export default function InventoryPage() {
  return (
    <main className="page">
      <h1>Inventory</h1>
      <p>{vehicles.length} vehicles</p>
    </main>
  )
}
