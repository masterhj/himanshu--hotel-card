import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '../../lib/apiClient';
import { useAuth } from '../../state/AuthProvider';

export default function StaffLoginPage() {
  const { user, restoring, signIn } = useAuth();
  const navigate = useNavigate();

  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!restoring && user) return <Navigate to="/staff/board" replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await signIn({ restaurantSlug, email, password });
      navigate('/staff/board');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Sign in failed. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container py-5" style={{ maxWidth: '28rem' }}>
      <h1 className="h4 mb-1">Staff sign in</h1>
      <p className="text-body-secondary small mb-4">
        Sign in to your own restaurant. Ask the owner if you do not know its short name.
      </p>

      <form className="rc-card p-4" onSubmit={submit}>
        <div className="mb-3">
          <label className="form-label" htmlFor="restaurant-slug">
            Restaurant
          </label>
          <input
            id="restaurant-slug"
            className="form-control"
            required
            autoComplete="organization"
            placeholder="kebab-kothi"
            value={restaurantSlug}
            onChange={(event) => setRestaurantSlug(event.target.value.trim())}
          />
        </div>

        <div className="mb-3">
          <label className="form-label" htmlFor="staff-email">
            Email
          </label>
          <input
            id="staff-email"
            type="email"
            className="form-control"
            required
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value.trim())}
          />
        </div>

        <div className="mb-3">
          <label className="form-label" htmlFor="staff-password">
            Password
          </label>
          <input
            id="staff-password"
            type="password"
            className="form-control"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>

        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            {error}
          </div>
        )}

        <button type="submit" className="btn btn-primary w-100" disabled={submitting}>
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p className="text-center mt-3 mb-0">
        <Link to="/" className="small">
          Back to restaurants
        </Link>
      </p>
    </div>
  );
}
