import { Link, Outlet } from 'react-router-dom';

export default function GuestLayout() {
  return (
    <div className="rc-shell">
      <header className="border-bottom bg-white">
        <nav className="container d-flex align-items-center justify-content-between py-3">
          <Link to="/" className="fw-semibold text-body text-decoration-none">
            Restaurant Controller
          </Link>
          <Link to="/staff/login" className="btn btn-outline-secondary btn-sm">
            Staff sign in
          </Link>
        </nav>
      </header>

      <main className="rc-main">
        <Outlet />
      </main>

      <footer className="border-top py-4 mt-5">
        <div className="container small text-body-secondary">
          Allergen information is entered by kitchen staff and is best-effort. Always tell staff
          about a severe allergy.
        </div>
      </footer>
    </div>
  );
}
