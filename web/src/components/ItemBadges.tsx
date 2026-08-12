import type { Allergen, OrderStatus } from '../api/types';

const SPICE_LABELS = ['Not spicy', 'Mild', 'Medium', 'Hot'];

const STATUS_STYLES: Record<OrderStatus, { label: string; className: string }> = {
  placed: { label: 'Placed', className: 'text-bg-secondary' },
  accepted: { label: 'Accepted', className: 'text-bg-info' },
  preparing: { label: 'Preparing', className: 'text-bg-warning' },
  ready: { label: 'Ready', className: 'text-bg-primary' },
  served: { label: 'Served', className: 'text-bg-success' },
  rejected: { label: 'Rejected', className: 'text-bg-danger' },
  cancelled: { label: 'Cancelled', className: 'text-bg-dark' },
};

export function DietMark({ isVeg }: { isVeg: boolean }) {
  const label = isVeg ? 'Vegetarian' : 'Non-vegetarian';

  return (
    <span
      className={`rc-diet-mark ${isVeg ? 'is-veg' : 'is-non-veg'}`}
      role="img"
      aria-label={label}
      title={label}
    />
  );
}

export function SpiceLevel({ level }: { level: number }) {
  if (level <= 0) return null;

  return (
    <span className="rc-spice small" aria-label={SPICE_LABELS[level] ?? 'Spicy'}>
      {'▲'.repeat(level)}
    </span>
  );
}

export function AllergenList({ allergens }: { allergens: Allergen[] }) {
  if (allergens.length === 0) return null;

  return (
    <p className="small text-body-secondary mb-0">
      Contains {allergens.map((allergen) => allergen.name.toLowerCase()).join(', ')}
    </p>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const style = STATUS_STYLES[status];
  return <span className={`badge ${style.className}`}>{style.label}</span>;
}

export function PriceBand({ band }: { band: number }) {
  return (
    <span aria-label={`Price band ${band} of 4`} title={`Price band ${band} of 4`}>
      {'₹'.repeat(band)}
      <span className="text-body-tertiary">{'₹'.repeat(4 - band)}</span>
    </span>
  );
}
