import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCuisines, useRestaurants } from '../../api/guest';
import type { DiscoveryFilters } from '../../api/guest';
import type { Restaurant } from '../../api/types';
import { CardSkeletonGrid, EmptyState, ErrorState } from '../../components/AsyncStates';
import { PriceBand } from '../../components/ItemBadges';

const PRICE_BANDS = [1, 2, 3, 4];

function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <article className="rc-card h-100 overflow-hidden">
      <div className="rc-cover" role="img" aria-label={`${restaurant.name} cover image`} />
      <div className="p-3">
        <div className="d-flex justify-content-between align-items-start gap-2">
          <h2 className="h6 mb-1">
            <Link to={`/r/${restaurant.slug}`} className="stretched-link text-body">
              {restaurant.name}
            </Link>
          </h2>
          <span className="badge text-bg-light border">
            {restaurant.ratingAvg.toFixed(1)}
            <span className="visually-hidden"> out of 5</span>
          </span>
        </div>

        <p className="small text-body-secondary mb-2">
          {restaurant.cuisines.map((cuisine) => cuisine.name).join(' · ')}
        </p>

        <p className="small text-body-secondary mb-2">{restaurant.city}</p>

        <div className="d-flex align-items-center gap-2 small">
          <PriceBand band={restaurant.priceBand} />
          {restaurant.isPureVeg && <span className="badge text-bg-success">Pure veg</span>}
          <span className="text-body-tertiary">{restaurant.ratingCount} reviews</span>
        </div>
      </div>
    </article>
  );
}

export default function DiscoveryPage() {
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState<DiscoveryFilters>({
    q: '',
    cuisine: '',
    veg: false,
    priceBands: [],
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((current) => ({ ...current, q: searchInput }));
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const cuisines = useCuisines();
  const restaurants = useRestaurants(filters);

  const results = useMemo(
    () => restaurants.data?.pages.flatMap((page) => page.data) ?? [],
    [restaurants.data],
  );

  const togglePriceBand = (band: number) => {
    setFilters((current) => ({
      ...current,
      priceBands: current.priceBands.includes(band)
        ? current.priceBands.filter((value) => value !== band)
        : [...current.priceBands, band],
    }));
  };

  return (
    <div className="container py-4">
      <h1 className="h3 mb-1">Find somewhere to eat</h1>
      <p className="text-body-secondary">
        Search by dish, cuisine or restaurant. Scan the code on your table to order.
      </p>

      <section className="rc-card p-3 mb-4" aria-label="Filters">
        <div className="row g-3 align-items-end">
          <div className="col-12 col-lg-5">
            <label htmlFor="discovery-search" className="form-label small fw-semibold">
              Search
            </label>
            <input
              id="discovery-search"
              type="search"
              className="form-control"
              placeholder="biryani, dosa, Bengali..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>

          <div className="col-12 col-sm-6 col-lg-3">
            <label htmlFor="discovery-cuisine" className="form-label small fw-semibold">
              Cuisine
            </label>
            <select
              id="discovery-cuisine"
              className="form-select"
              value={filters.cuisine}
              onChange={(event) =>
                setFilters((current) => ({ ...current, cuisine: event.target.value }))
              }
            >
              <option value="">Any cuisine</option>
              {cuisines.data?.data.map((cuisine) => (
                <option key={cuisine.slug} value={cuisine.slug}>
                  {cuisine.name}
                </option>
              ))}
            </select>
          </div>

          <div className="col-12 col-sm-6 col-lg-4">
            <fieldset>
              <legend className="form-label small fw-semibold float-none">Price</legend>
              <div className="d-flex flex-wrap gap-2">
                {PRICE_BANDS.map((band) => (
                  <div className="form-check" key={band}>
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id={`band-${band}`}
                      checked={filters.priceBands.includes(band)}
                      onChange={() => togglePriceBand(band)}
                    />
                    <label className="form-check-label small" htmlFor={`band-${band}`}>
                      <PriceBand band={band} />
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="col-12">
            <div className="form-check form-switch">
              <input
                className="form-check-input"
                type="checkbox"
                role="switch"
                id="veg-only"
                checked={filters.veg}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, veg: event.target.checked }))
                }
              />
              <label className="form-check-label" htmlFor="veg-only">
                Pure vegetarian only
              </label>
            </div>
          </div>
        </div>
      </section>

      {restaurants.isPending && <CardSkeletonGrid />}

      {restaurants.isError && (
        <ErrorState
          message="We could not load restaurants just now."
          onRetry={() => restaurants.refetch()}
        />
      )}

      {restaurants.isSuccess && results.length === 0 && (
        <EmptyState
          title="Nothing matches those filters"
          description="Try a different dish, or clear a filter or two."
          action={
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={() => {
                setSearchInput('');
                setFilters({ q: '', cuisine: '', veg: false, priceBands: [] });
              }}
            >
              Clear filters
            </button>
          }
        />
      )}

      {results.length > 0 && (
        <>
          <div className="row g-3">
            {results.map((restaurant) => (
              <div className="col-12 col-sm-6 col-lg-4" key={restaurant.id}>
                <RestaurantCard restaurant={restaurant} />
              </div>
            ))}
          </div>

          {restaurants.hasNextPage && (
            <div className="text-center mt-4">
              <button
                type="button"
                className="btn btn-outline-primary"
                onClick={() => restaurants.fetchNextPage()}
                disabled={restaurants.isFetchingNextPage}
              >
                {restaurants.isFetchingNextPage ? 'Loading...' : 'Show more'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
