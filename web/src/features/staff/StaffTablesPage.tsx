import { useState } from 'react';
import {
  useCloseSession,
  useCreateTable,
  useDeleteTable,
  useOpenSession,
  useRotateQrToken,
  useTables,
} from '../../api/staff';
import { ApiError } from '../../lib/apiClient';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { useAuth } from '../../state/AuthProvider';

function guestLink(qrToken: string) {
  return `${window.location.origin}/t/${qrToken}`;
}

export default function StaffTablesPage() {
  const { user } = useAuth();
  const tables = useTables();
  const createTable = useCreateTable();
  const rotate = useRotateQrToken();
  const remove = useDeleteTable();
  const openSession = useOpenSession();
  const closeSession = useCloseSession();

  const [label, setLabel] = useState('');
  const [seats, setSeats] = useState('4');
  const [message, setMessage] = useState<string | null>(null);

  const canWrite = user?.role === 'owner';
  const canSeat = user?.role === 'owner' || user?.role === 'waiter';

  const report = (error: unknown) => {
    setMessage(error instanceof ApiError ? error.message : 'That did not work. Try again.');
  };

  if (tables.isPending) return <ListSkeleton rows={4} />;

  if (tables.isError) {
    return <ErrorState message="Tables did not load." onRetry={() => tables.refetch()} />;
  }

  return (
    <>
      <h1 className="h4 mb-3">Tables</h1>

      {message && (
        <div className="alert alert-warning" role="alert">
          {message}
        </div>
      )}

      {canWrite && (
        <form
          className="rc-card p-3 mb-4 d-flex flex-wrap gap-2 align-items-end"
          onSubmit={(event) => {
            event.preventDefault();
            setMessage(null);
            createTable.mutate(
              { label: label.trim(), seats: Number(seats) },
              { onSuccess: () => setLabel(''), onError: report },
            );
          }}
        >
          <div>
            <label className="form-label small" htmlFor="table-label">
              Label
            </label>
            <input
              id="table-label"
              className="form-control form-control-sm"
              required
              maxLength={40}
              placeholder="T12"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>

          <div>
            <label className="form-label small" htmlFor="table-seats">
              Seats
            </label>
            <input
              id="table-seats"
              type="number"
              min="1"
              max="40"
              className="form-control form-control-sm"
              required
              value={seats}
              onChange={(event) => setSeats(event.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-outline-primary btn-sm" disabled={createTable.isPending}>
            Add table
          </button>
        </form>
      )}

      {tables.data.data.length === 0 ? (
        <EmptyState title="No tables yet" description="Add your floor plan one table at a time." />
      ) : (
        <div className="row g-3">
          {tables.data.data.map((table) => (
            <div className="col-12 col-md-6 col-xl-4" key={table.id}>
              <article className="rc-card p-3 h-100">
                <div className="d-flex justify-content-between align-items-start mb-2">
                  <div>
                    <h2 className="h6 mb-0">Table {table.label}</h2>
                    <p className="small text-body-secondary mb-0">{table.seats} seats</p>
                  </div>
                  <span
                    className={`badge ${table.status === 'free' ? 'text-bg-success' : 'text-bg-warning'}`}
                  >
                    {table.status === 'free' ? 'Free' : 'Occupied'}
                  </span>
                </div>

                <label className="form-label small mb-1" htmlFor={`link-${table.id}`}>
                  Guest link
                </label>
                <input
                  id={`link-${table.id}`}
                  className="form-control form-control-sm mb-3"
                  readOnly
                  value={guestLink(table.qrToken)}
                  onFocus={(event) => event.target.select()}
                />

                <div className="d-flex flex-wrap gap-2">
                  {canSeat && table.status === 'free' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={openSession.isPending}
                      onClick={() => {
                        setMessage(null);
                        openSession.mutate(table.id, { onError: report });
                      }}
                    >
                      Seat guests
                    </button>
                  )}

                  {canSeat && table.openSessionId && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      disabled={closeSession.isPending}
                      onClick={() => {
                        setMessage(null);
                        closeSession.mutate(table.openSessionId as number, { onError: report });
                      }}
                    >
                      Close session
                    </button>
                  )}

                  {canWrite && (
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      disabled={rotate.isPending}
                      onClick={() => {
                        setMessage(null);
                        rotate.mutate(table.id, { onError: report });
                      }}
                    >
                      New QR code
                    </button>
                  )}

                  {canWrite && (
                    <button
                      type="button"
                      className="btn btn-link btn-sm text-danger"
                      disabled={remove.isPending}
                      onClick={() => {
                        setMessage(null);
                        remove.mutate(table.id, { onError: report });
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </article>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
