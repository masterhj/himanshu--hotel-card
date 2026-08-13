import { useNavigate } from 'react-router-dom';
import { useMenu } from '../../api/guest';
import { ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { useCart } from '../../state/CartProvider';
import { cartItemCount, cartSubtotalPaise } from '../../state/cartReducer';
import { formatPaise } from '../../lib/money';
import { useSessionContext } from '../table/SessionLayout';
import AssistantPanel from '../assistant/AssistantPanel';
import MenuList from './MenuList';

export default function SessionMenuPage() {
  const { session, sessionId } = useSessionContext();
  const menu = useMenu(session.restaurant.slug);
  const { cart, dispatch } = useCart();
  const navigate = useNavigate();

  if (menu.isPending) return <ListSkeleton rows={6} />;

  if (menu.isError) {
    return <ErrorState message="The menu did not load." onRetry={() => menu.refetch()} />;
  }

  const count = cartItemCount(cart);

  return (
    <>
      {session.closedAt && (
        <div className="alert alert-secondary" role="status">
          This session has been closed, so no more orders can be placed.
        </div>
      )}

      {!session.closedAt && (
        <AssistantPanel
          sessionId={sessionId}
          menu={menu.data}
          restaurantSlug={session.restaurant.slug}
        />
      )}

      <MenuList
        menu={menu.data}
        onAdd={
          session.closedAt
            ? undefined
            : (item, modifiers, note, quantity) =>
                dispatch({
                  type: 'add',
                  restaurantSlug: session.restaurant.slug,
                  item,
                  modifiers,
                  note,
                  quantity,
                })
        }
      />

      {count > 0 && (
        <div className="rc-sticky-bar py-3 mt-4">
          <div className="d-flex justify-content-between align-items-center gap-3">
            <div>
              <strong>{count}</strong> {count === 1 ? 'item' : 'items'}
              <span className="text-body-secondary"> · {formatPaise(cartSubtotalPaise(cart))}</span>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => navigate('cart')}>
              View cart
            </button>
          </div>
        </div>
      )}
    </>
  );
}
