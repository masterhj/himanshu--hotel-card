import { useParams } from 'react-router-dom';
import { useMenu, useRestaurant, useReviews } from '../../api/guest';
import type { OpeningHours } from '../../api/types';
import { CardSkeletonGrid, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { PriceBand } from '../../components/ItemBadges';
import MenuList from '../menu/MenuList';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toClockTime(value: string) {
  const [hours, minutes] = value.split(':');
  return `${hours}:${minutes}`;
}

function OpeningHoursTable({ hours }: { hours: OpeningHours[] }) {
  const byDay = new Map<number, OpeningHours[]>();
  for (const slot of hours) {
    if (!byDay.has(slot.dayOfWeek)) byDay.set(slot.dayOfWeek, []);
    byDay.get(slot.dayOfWeek)?.push(slot);
  }

  return (
    <table className="table table-sm mb-0">
      <caption className="visually-hidden">Opening hours by day</caption>
      <tbody>
        {DAYS.map((day, index) => {
          const slots = byDay.get(index) ?? [];
          return (
            <tr key={day}>
              <th scope="row" className="fw-normal">
                {day}
              </th>
              <td className="text-end">
                {slots.length === 0
                  ? 'Closed'
                  : slots
                      .map((slot) => `${toClockTime(slot.opensAt)} to ${toClockTime(slot.closesAt)}`)
                      .join(', ')}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function RestaurantPage() {
  const { slug = '' } = useParams();
  const restaurant = useRestaurant(slug);
  const menu = useMenu(slug);
  const reviews = useReviews(slug);

  if (restaurant.isPending) {
    return (
      <div className="container py-4">
        <CardSkeletonGrid count={1} />
      </div>
    );
  }

  if (restaurant.isError) {
    return (
      <div className="container py-4">
        <ErrorState
          title="We could not find that restaurant"
          message="It may have closed, or the link may be wrong."
        />
      </div>
    );
  }

  const detail = restaurant.data;

  return (
    <div className="container py-4">
      <div className="rc-card overflow-hidden mb-4">
        <div className="rc-cover" role="img" aria-label={`${detail.name} cover image`} />

        <div className="p-3 p-md-4">
          <div className="d-flex flex-wrap justify-content-between align-items-start gap-3">
            <div>
              <h1 className="h3 mb-1">{detail.name}</h1>
              <p className="text-body-secondary mb-2">
                {detail.cuisines.map((cuisine) => cuisine.name).join(' · ')}
              </p>
              <p className="mb-1">{detail.description}</p>
              <p className="small text-body-secondary mb-0">
                {detail.addressLine}, {detail.city} · {detail.phone}
              </p>
            </div>

            <div className="text-md-end">
              <div className="mb-1">
                <span className="badge text-bg-light border fs-6">
                  {detail.ratingAvg.toFixed(1)}
                  <span className="visually-hidden"> out of 5</span>
                </span>
                <span className="small text-body-secondary ms-2">
                  {detail.ratingCount} reviews
                </span>
              </div>
              <div className="mb-2">
                <PriceBand band={detail.priceBand} />
              </div>
              <span className={`badge ${detail.isOpenNow ? 'text-bg-success' : 'text-bg-secondary'}`}>
                {detail.isOpenNow ? 'Open now' : 'Closed now'}
              </span>
              {detail.isPureVeg && <span className="badge text-bg-success ms-2">Pure veg</span>}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-12 col-lg-8">
          <h2 className="h4 mb-3">Menu</h2>

          {menu.isPending && <ListSkeleton rows={6} />}
          {menu.isError && (
            <ErrorState message="The menu did not load." onRetry={() => menu.refetch()} />
          )}
          {menu.isSuccess && <MenuList menu={menu.data} />}
        </div>

        <div className="col-12 col-lg-4">
          <section className="rc-card p-3 mb-4">
            <h2 className="h6 mb-3">Opening hours</h2>
            <OpeningHoursTable hours={detail.openingHours} />
          </section>

          <section className="rc-card p-3">
            <h2 className="h6 mb-3">What guests said</h2>

            {reviews.isPending && <ListSkeleton rows={3} />}
            {reviews.isError && <ErrorState message="Reviews did not load." />}

            {reviews.isSuccess && reviews.data.data.length === 0 && (
              <p className="small text-body-secondary mb-0">No reviews yet.</p>
            )}

            {reviews.isSuccess && (
              <ul className="list-unstyled vstack gap-3 mb-0">
                {reviews.data.data.map((review) => (
                  <li key={review.id}>
                    <div className="small fw-semibold">
                      {review.rating} out of 5
                    </div>
                    <p className="small text-body-secondary mb-0">{review.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
