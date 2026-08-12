import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { usePlaceOrder } from '../../api/guest';
import { ApiError } from '../../lib/apiClient';
import { formatPaise } from '../../lib/money';
import { EmptyState } from '../../components/AsyncStates';
import { DietMark } from '../../components/ItemBadges';
import { useCart } from '../../state/CartProvider';
import { cartSubtotalPaise, lineTotalPaise, toOrderItems } from '../../state/cartReducer';
import { useSessionContext } from '../table/SessionLayout';

export default function CartPage() {
  const { session, sessionId } = useSessionContext();
  const { cart, dispatch } = useCart();
  const navigate = useNavigate();
  const placeOrder = usePlaceOrder(sessionId);
  const attemptKey = useRef(crypto.randomUUID());

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        title="Your cart is empty"
        description="Add something from the menu and it will show up here."
        action={
          <Link className="btn btn-outline-primary btn-sm" to="..">
            Back to the menu
          </Link>
        }
      />
    );
  }

  const subtotal = cartSubtotalPaise(cart);

  const submit = () => {
    placeOrder.mutate(
      { idempotencyKey: attemptKey.current, items: toOrderItems(cart) },
      {
        onSuccess: () => {
          attemptKey.current = crypto.randomUUID();
          dispatch({ type: 'clear' });
          navigate('../orders');
        },
      },
    );
  };

  return (
    <div className="row g-4">
      <div className="col-12 col-lg-8">
        <ul className="list-unstyled vstack gap-3 mb-0">
          {cart.lines.map((line) => (
            <li className="rc-card p-3" key={line.key}>
              <div className="d-flex justify-content-between gap-3">
                <div className="flex-grow-1">
                  <div className="d-flex align-items-center gap-2">
                    <DietMark isVeg={line.isVeg} />
                    <h2 className="h6 mb-0">{line.name}</h2>
                  </div>

                  {line.modifiers.length > 0 && (
                    <p className="small text-body-secondary mb-1 mt-1">
                      {line.modifiers.map((modifier) => modifier.name).join(', ')}
                    </p>
                  )}

                  <label className="form-label small mb-1 mt-2" htmlFor={`note-${line.key}`}>
                    Note for the kitchen
                  </label>
                  <input
                    id={`note-${line.key}`}
                    type="text"
                    className="form-control form-control-sm"
                    maxLength={200}
                    value={line.note}
                    onChange={(event) =>
                      dispatch({ type: 'setNote', key: line.key, note: event.target.value })
                    }
                  />
                </div>

                <div className="text-end flex-shrink-0">
                  <div className="fw-semibold mb-2">{formatPaise(lineTotalPaise(line))}</div>

                  <div className="btn-group btn-group-sm" role="group" aria-label={`Quantity of ${line.name}`}>
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => dispatch({ type: 'decrement', key: line.key })}
                      aria-label={`One fewer ${line.name}`}
                    >
                      −
                    </button>
                    <span className="btn btn-outline-secondary disabled">{line.quantity}</span>
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={() => dispatch({ type: 'increment', key: line.key })}
                      aria-label={`One more ${line.name}`}
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-link btn-sm text-danger d-block ms-auto mt-1"
                    onClick={() => dispatch({ type: 'remove', key: line.key })}
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="col-12 col-lg-4">
        <div className="rc-card p-3">
          <div className="d-flex justify-content-between mb-2">
            <span>Subtotal</span>
            <strong>{formatPaise(subtotal)}</strong>
          </div>
          <p className="small text-body-secondary">
            Tax is added when the order is placed and shown on the bill.
          </p>

          {placeOrder.isError && (
            <div className="alert alert-danger py-2 small" role="alert">
              {placeOrder.error instanceof ApiError
                ? placeOrder.error.message
                : 'The order did not go through. Please try again.'}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary w-100"
            onClick={submit}
            disabled={placeOrder.isPending || Boolean(session.closedAt)}
          >
            {placeOrder.isPending ? 'Sending to the kitchen...' : 'Place order'}
          </button>

          {session.closedAt && (
            <p className="small text-body-secondary mt-2 mb-0">
              This session is closed, so orders cannot be placed.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
