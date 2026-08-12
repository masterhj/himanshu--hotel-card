import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCreateReview, useSessionReview } from '../../api/guest';
import { ApiError } from '../../lib/apiClient';
import { ListSkeleton } from '../../components/AsyncStates';
import { useSessionContext } from '../table/SessionLayout';

const RATINGS = [1, 2, 3, 4, 5];

export default function ReviewPage() {
  const { session, sessionId } = useSessionContext();
  const existing = useSessionReview(sessionId);
  const create = useCreateReview(sessionId);

  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');

  if (existing.isPending) return <ListSkeleton rows={2} />;

  if (existing.data || create.isSuccess) {
    const review = create.data ?? existing.data;

    return (
      <div className="rc-card p-4">
        <h2 className="h5 mb-2">Thank you</h2>
        <p className="text-body-secondary mb-1">
          You rated {session.restaurant.name} {review?.rating} out of 5.
        </p>
        <p className="mb-3">{review?.body}</p>
        <Link className="btn btn-outline-primary btn-sm" to={`/r/${session.restaurant.slug}`}>
          Back to the restaurant
        </Link>
      </div>
    );
  }

  return (
    <form
      className="rc-card p-4"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate({ rating, body });
      }}
    >
      <h2 className="h5 mb-3">How was your meal?</h2>

      <fieldset className="mb-3">
        <legend className="form-label float-none">Rating</legend>
        <div className="d-flex gap-3">
          {RATINGS.map((value) => (
            <div className="form-check" key={value}>
              <input
                className="form-check-input"
                type="radio"
                name="rating"
                id={`rating-${value}`}
                checked={rating === value}
                onChange={() => setRating(value)}
              />
              <label className="form-check-label" htmlFor={`rating-${value}`}>
                {value}
              </label>
            </div>
          ))}
        </div>
      </fieldset>

      <div className="mb-3">
        <label className="form-label" htmlFor="review-body">
          What stood out?
        </label>
        <textarea
          id="review-body"
          className="form-control"
          rows={4}
          maxLength={1000}
          required
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>

      {create.isError && (
        <div className="alert alert-danger py-2 small" role="alert">
          {create.error instanceof ApiError
            ? create.error.message
            : 'That review did not save. Please try again.'}
        </div>
      )}

      <button type="submit" className="btn btn-primary" disabled={create.isPending}>
        {create.isPending ? 'Sending...' : 'Send review'}
      </button>
    </form>
  );
}
