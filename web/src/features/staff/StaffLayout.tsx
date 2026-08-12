import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { ListSkeleton } from '../../components/AsyncStates';
import { useAuth } from '../../state/AuthProvider';

const TABS = [
  { to: '/staff/board', label: 'Order board' },
  { to: '/staff/menu', label: 'Menu' },
  { to: '/staff/tables', label: 'Tables' },
];

export default function StaffLayout() {
  const { user, restoring, signOut } = useAuth();
  const navigate = useNavigate();

  if (restoring) {
    return (
      <div className="container py-4">
        <ListSkeleton rows={3} />
      </div>
    );
  }

  if (!user) return <Navigate to="/staff/login" replace />;

  return (
    <div className="rc-shell">
      <header className="border-bottom bg-white">
        <div className="container d-flex flex-wrap align-items-center justify-content-between gap-2 py-3">
          <nav>
            <ul className="nav nav-pills gap-2">
              {TABS.map((tab) => (
                <li className="nav-item" key={tab.to}>
                  <NavLink
                    to={tab.to}
                    className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  >
                    {tab.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="d-flex align-items-center gap-3">
            <span className="small text-body-secondary">
              {user.name} · {user.role}
            </span>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={async () => {
                await signOut();
                navigate('/staff/login');
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="rc-main container py-4">
        <Outlet />
      </main>
    </div>
  );
}
