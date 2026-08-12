import type { ReactNode } from 'react';

export function Skeleton({ height = '1rem', width = '100%' }: { height?: string; width?: string }) {
  return <div className="rc-skeleton" style={{ height, width }} aria-hidden="true" />;
}

export function CardSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="row g-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div className="col-12 col-sm-6 col-lg-4" key={index}>
          <div className="rc-card p-3">
            <Skeleton height="9rem" />
            <div className="mt-3">
              <Skeleton height="1.1rem" width="70%" />
            </div>
            <div className="mt-2">
              <Skeleton height="0.9rem" width="45%" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="vstack gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div className="rc-card p-3" key={index}>
          <Skeleton height="1.1rem" width="55%" />
          <div className="mt-2">
            <Skeleton height="0.85rem" width="80%" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rc-card text-center p-5">
      <h2 className="h5 mb-2">{title}</h2>
      <p className="text-body-secondary mb-3">{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = 'That did not load',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rc-card p-4" role="alert">
      <h2 className="h6 mb-2">{title}</h2>
      <p className="text-body-secondary mb-3">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
