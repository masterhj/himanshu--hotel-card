import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useBoard, useTransitionOrder } from '../../api/staff';
import type { Order, OrderStatus, StaffRole } from '../../api/types';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { OrderStatusBadge } from '../../components/ItemBadges';
import { getAccessToken } from '../../lib/apiClient';
import { formatPaise } from '../../lib/money';
import { useRestaurantEvents } from '../../lib/socket';
import { useAuth } from '../../state/AuthProvider';

type Move = { to: OrderStatus; label: string; roles: StaffRole[]; needsReason?: boolean };

const MOVES: Record<string, Move[]> = {
  placed: [
    { to: 'accepted', label: 'Accept', roles: ['kitchen', 'owner'] },
    { to: 'rejected', label: 'Reject', roles: ['kitchen', 'owner'], needsReason: true },
  ],
  accepted: [
    { to: 'preparing', label: 'Start cooking', roles: ['kitchen', 'owner'] },
    { to: 'cancelled', label: 'Cancel', roles: ['owner'], needsReason: true },
  ],
  preparing: [
    { to: 'ready', label: 'Ready', roles: ['kitchen', 'owner'] },
    { to: 'cancelled', label: 'Cancel', roles: ['owner'], needsReason: true },
  ],
  ready: [
    { to: 'served', label: 'Served', roles: ['waiter', 'owner'] },
    { to: 'cancelled', label: 'Cancel', roles: ['owner'], needsReason: true },
  ],
};

function OrderTicket({
  order,
  role,
  onMove,
  pending,
}: {
  order: Order;
  role: StaffRole;
  onMove: (orderId: number, to: OrderStatus, reason?: string) => void;
  pending: boolean;
}) {
  const [reasonFor, setReasonFor] = useState<OrderStatus | null>(null);
  const [reason, setReason] = useState('');

  const moves = (MOVES[order.status] ?? []).filter((move) => move.roles.includes(role));

  return (
    <article className="rc-card p-3">
      <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
        <div>
          <h3 className="h6 mb-0">#{order.id}</h3>
          <p className="small text-body-secondary mb-0">
            {new Date(order.placedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      <ul className="list-unstyled small vstack gap-1 mb-2">
        {order.items.map((item) => (
          <li key={item.id}>
            <strong>{item.quantity}×</strong> {item.itemName}
            {item.modifiers.length > 0 && (
              <span className="text-body-secondary">
                {' '}
                ({item.modifiers.map((modifier) => modifier.name).join(', ')})
              </span>
            )}
            {item.note && <span className="d-block text-danger">Note: {item.note}</span>}
          </li>
        ))}
      </ul>

      <div className="d-flex justify-content-between small text-body-secondary border-top pt-2 mb-2">
        <span>Total</span>
        <span>{formatPaise(order.totalPaise)}</span>
      </div>

      {reasonFor && (
        <div className="mb-2">
          <label className="form-label small" htmlFor={`reason-${order.id}`}>
            Reason
          </label>
          <input
            id={`reason-${order.id}`}
            className="form-control form-control-sm"
            value={reason}
            minLength={3}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="d-flex gap-2 mt-2">
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={reason.trim().length < 3 || pending}
              onClick={() => {
                onMove(order.id, reasonFor, reason.trim());
                setReasonFor(null);
                setReason('');
              }}
            >
              Confirm
            </button>
            <button
              type="button"
              className="btn btn-link btn-sm"
              onClick={() => setReasonFor(null)}
            >
              Back
            </button>
          </div>
        </div>
      )}

      {!reasonFor && (
        <div className="d-flex flex-wrap gap-2">
          {moves.map((move) => (
            <button
              key={move.to}
              type="button"
              className={`btn btn-sm ${move.needsReason ? 'btn-outline-danger' : 'btn-primary'}`}
              disabled={pending}
              onClick={() =>
                move.needsReason ? setReasonFor(move.to) : onMove(order.id, move.to)
              }
            >
              {move.label}
            </button>
          ))}
          {moves.length === 0 && (
            <span className="small text-body-tertiary">Nothing for your role to do here</span>
          )}
        </div>
      )}
    </article>
  );
}

export default function BoardPage() {
  const { user } = useAuth();
  const board = useBoard();
  const transition = useTransitionOrder();
  const queryClient = useQueryClient();

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['board'] });
  }, [queryClient]);

  useRestaurantEvents(getAccessToken(), refresh);

  if (board.isPending) return <ListSkeleton rows={3} />;

  if (board.isError) {
    return <ErrorState message="The board did not load." onRetry={() => board.refetch()} />;
  }

  const { tables, today } = board.data;

  return (
    <>
      <section className="row g-3 mb-4" aria-label="Today so far">
        <div className="col-12 col-md-4">
          <div className="rc-card p-3">
            <p className="small text-body-secondary mb-1">Revenue today</p>
            <p className="h4 mb-0">{formatPaise(today.revenuePaise)}</p>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="rc-card p-3">
            <p className="small text-body-secondary mb-1">Orders served today</p>
            <p className="h4 mb-0">{today.orderCount}</p>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="rc-card p-3">
            <p className="small text-body-secondary mb-1">Median prep time</p>
            <p className="h4 mb-0">
              {today.medianPrepMinutes === null ? 'No data yet' : `${today.medianPrepMinutes} min`}
            </p>
          </div>
        </div>
      </section>

      {transition.isError && (
        <div className="alert alert-danger" role="alert">
          That move was refused. The board may have changed since you last looked.
        </div>
      )}

      {tables.length === 0 ? (
        <EmptyState
          title="No open orders"
          description="Orders appear here the moment a guest places one."
        />
      ) : (
        <div className="d-flex gap-3 overflow-auto pb-2">
          {tables.map((table) => (
            <section className="rc-board-column" key={table.tableLabel}>
              <h2 className="h6 mb-2">
                Table {table.tableLabel}
                <span className="badge text-bg-light border ms-2">{table.orders.length}</span>
              </h2>

              <div className="vstack gap-2">
                {table.orders.map((order) => (
                  <OrderTicket
                    key={order.id}
                    order={order}
                    role={user?.role ?? 'waiter'}
                    pending={transition.isPending}
                    onMove={(orderId, to, reason) => transition.mutate({ orderId, to, reason })}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
