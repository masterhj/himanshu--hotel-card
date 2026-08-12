import { Link, Navigate, useParams } from 'react-router-dom';
import { useTableResolution } from '../../api/guest';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';

export default function TableEntryPage() {
  const { qrToken = '' } = useParams();
  const resolution = useTableResolution(qrToken);

  if (resolution.isPending) {
    return (
      <div className="container py-4">
        <ListSkeleton rows={2} />
      </div>
    );
  }

  if (resolution.isError) {
    return (
      <div className="container py-4">
        <ErrorState
          title="That code did not work"
          message="The code may have been reprinted. Ask a member of staff for a fresh one."
        />
      </div>
    );
  }

  const { restaurant, table, session } = resolution.data;

  if (session) {
    return <Navigate to={`/s/${session.id}`} replace />;
  }

  return (
    <div className="container py-4">
      <EmptyState
        title={`Table ${table.label} is not open yet`}
        description={`Ask a member of staff at ${restaurant.name} to seat you, then scan the code again.`}
        action={
          <Link className="btn btn-outline-primary btn-sm" to={`/r/${restaurant.slug}`}>
            Look at the menu
          </Link>
        }
      />
    </div>
  );
}
