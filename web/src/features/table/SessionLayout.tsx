import { useCallback } from 'react';
import { NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../api/guest';
import type { Session } from '../../api/types';
import { ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { useCart } from '../../state/CartProvider';
import { cartItemCount } from '../../state/cartReducer';
import { useSessionEvents } from '../../lib/socket';

type SessionContext = { session: Session; sessionId: number };

export function useSessionContext() {
  return useOutletContext<SessionContext>();
}

const TABS = [
  { to: '.', label: 'Menu', end: true },
  { to: 'cart', label: 'Cart', end: false },
  { to: 'orders', label: 'Orders', end: false },
  { to: 'bill', label: 'Bill', end: false },
];

export default function SessionLayout() {
  const { sessionId: rawSessionId = '' } = useParams();
  const sessionId = Number(rawSessionId);
  const session = useSession(sessionId);
  const { cart } = useCart();
  const queryClient = useQueryClient();

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['sessionOrders', sessionId] });
    queryClient.invalidateQueries({ queryKey: ['bill', sessionId] });
  }, [queryClient, sessionId]);

  useSessionEvents(sessionId, refresh);

  if (session.isPending) {
    return (
      <div className="container py-4">
        <ListSkeleton rows={3} />
      </div>
    );
  }

  if (session.isError) {
    return (
      <div className="container py-4">
        <ErrorState
          title="We could not open that table"
          message="Scan the code on your table again, or ask a member of staff."
        />
      </div>
    );
  }

  const count = cartItemCount(cart);

  return (
    <div className="container py-4">
      <div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">{session.data.restaurant.name}</h1>
          <p className="text-body-secondary mb-0 small">
            Table {session.data.table.label}
            {session.data.closedAt && ' · this session has been closed'}
          </p>
        </div>
      </div>

      <nav className="mb-4">
        <ul className="nav nav-pills gap-2">
          {TABS.map((tab) => (
            <li className="nav-item" key={tab.label}>
              <NavLink
                to={tab.to}
                end={tab.end}
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
              >
                {tab.label}
                {tab.label === 'Cart' && count > 0 && (
                  <span className="badge text-bg-light ms-2">{count}</span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <Outlet context={{ session: session.data, sessionId } satisfies SessionContext} />
    </div>
  );
}
