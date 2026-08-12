import { Link } from 'react-router-dom';
import { useCancelOrder, useSessionOrders } from '../../api/guest';
import type { Order } from '../../api/types';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { OrderStatusBadge } from '../../components/ItemBadges';
import { formatPaise } from '../../lib/money';
import { useSessionContext } from '../table/SessionLayout';

const STEPS: { status: Order['status']; label: string }[] = [
  { status: 'placed', label: 'Sent to the kitchen' },
  { status: 'accepted', label: 'Accepted' },
  { status: 'preparing', label: 'Being cooked' },
  { status: 'ready', label: 'Ready' },
  { status: 'served', label: 'At your table' },
];

function progressFor(order: Order) {
  const timestamps = [
    order.placedAt,
    order.acceptedAt,
    order.preparingAt,
    order.readyAt,
    order.servedAt,
  ];

  return timestamps.filter(Boolean).length;
}

function OrderCard({ order, onCancel, cancelling }: {
  order: Order;
  onCancel: (id: number) => void;
  cancelling: boolean;
}) {
  const terminated = order.status === 'cancelled' || order.status === 'rejected';
  const reached = progressFor(order);

  return (
    <li className="rc-card p-3">
      <div className="d-flex justify-content-between align-items-start gap-3 mb-2">
        <div>
          <h2 className="h6 mb-1">Order #{order.id}</h2>
          <p className="small text-body-secondary mb-0">
            {new Date(order.placedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {!terminated && (
        <ol className="list-unstyled d-flex flex-wrap gap-2 small mb-3">
          {STEPS.map((step, index) => (
            <li
              key={step.status}
              className={index < reached ? 'fw-semibold text-success' : 'text-body-tertiary'}
            >
              {step.label}
              {index < STEPS.length - 1 && <span aria-hidden="true"> →</span>}
            </li>
          ))}
        </ol>
      )}

      {terminated && order.cancellationReason && (
        <p className="small text-body-secondary">Reason: {order.cancellationReason}</p>
      )}

      <ul className="list-unstyled vstack gap-1 mb-2">
        {order.items.map((item) => (
          <li key={item.id} className="d-flex justify-content-between gap-3 small">
            <span>
              {item.quantity} × {item.itemName}
              {item.modifiers.length > 0 && (
                <span className="text-body-secondary">
                  {' '}
                  ({item.modifiers.map((modifier) => modifier.name).join(', ')})
                </span>
              )}
              {item.note && <span className="text-body-tertiary d-block">Note: {item.note}</span>}
            </span>
            <span>{formatPaise(item.quantity * item.unitPricePaise)}</span>
          </li>
        ))}
      </ul>

      <div className="d-flex justify-content-between align-items-center border-top pt-2">
        <span className="small text-body-secondary">Including tax</span>
        <strong>{formatPaise(order.totalPaise)}</strong>
      </div>

      {order.status === 'placed' && (
        <button
          type="button"
          className="btn btn-outline-danger btn-sm mt-3"
          onClick={() => onCancel(order.id)}
          disabled={cancelling}
        >
          Cancel this order
        </button>
      )}
    </li>
  );
}

export default function OrdersPage() {
  const { sessionId } = useSessionContext();
  const orders = useSessionOrders(sessionId);
  const cancel = useCancelOrder(sessionId);

  if (orders.isPending) return <ListSkeleton rows={2} />;

  if (orders.isError) {
    return <ErrorState message="Your orders did not load." onRetry={() => orders.refetch()} />;
  }

  if (orders.data.data.length === 0) {
    return (
      <EmptyState
        title="No orders yet"
        description="Once you place an order it will show up here and update as the kitchen works."
        action={
          <Link className="btn btn-outline-primary btn-sm" to="..">
            Back to the menu
          </Link>
        }
      />
    );
  }

  return (
    <>
      {cancel.isError && (
        <div className="alert alert-danger" role="alert">
          That order could not be cancelled. The kitchen may have already started it.
        </div>
      )}

      <ul className="list-unstyled vstack gap-3 mb-0">
        {orders.data.data.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            cancelling={cancel.isPending}
            onCancel={(id) => cancel.mutate(id)}
          />
        ))}
      </ul>
    </>
  );
}
