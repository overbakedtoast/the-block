import type { Vehicle } from '../../types/vehicle'

export default function SellerCard({ vehicle }: { vehicle: Vehicle }) {
  return (
    <section className="detail-section seller" aria-labelledby="seller-heading">
      <h2 id="seller-heading" className="detail-section__title">
        Seller
      </h2>
      <p>
        <strong>{vehicle.selling_dealership}</strong>
      </p>
      <p>
        {vehicle.city}, {vehicle.province}
      </p>
    </section>
  )
}
