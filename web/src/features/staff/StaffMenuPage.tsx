import { useState } from 'react';
import {
  useCreateCategory,
  useCreateMenuItem,
  useDeleteMenuItem,
  useSetItemAvailability,
  useStaffMenu,
} from '../../api/staff';
import type { MenuItem } from '../../api/types';
import { EmptyState, ErrorState, ListSkeleton } from '../../components/AsyncStates';
import { DietMark } from '../../components/ItemBadges';
import { formatPaise } from '../../lib/money';
import { useAuth } from '../../state/AuthProvider';

function NewItemForm({ categoryId, onDone }: { categoryId: number; onDone: () => void }) {
  const create = useCreateMenuItem();
  const [name, setName] = useState('');
  const [rupees, setRupees] = useState('');
  const [isVeg, setIsVeg] = useState(true);
  const [prepMinutes, setPrepMinutes] = useState('15');

  return (
    <form
      className="border-top pt-3 mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        create.mutate(
          {
            categoryId,
            name: name.trim(),
            description: '',
            pricePaise: Math.round(Number(rupees) * 100),
            isVeg,
            spiceLevel: 0,
            prepMinutes: Number(prepMinutes),
            isAvailable: true,
            allergens: [],
          },
          { onSuccess: onDone },
        );
      }}
    >
      <div className="row g-2 align-items-end">
        <div className="col-12 col-md-4">
          <label className="form-label small" htmlFor={`name-${categoryId}`}>
            Name
          </label>
          <input
            id={`name-${categoryId}`}
            className="form-control form-control-sm"
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="col-6 col-md-3">
          <label className="form-label small" htmlFor={`price-${categoryId}`}>
            Price in rupees
          </label>
          <input
            id={`price-${categoryId}`}
            type="number"
            min="0"
            step="1"
            className="form-control form-control-sm"
            required
            value={rupees}
            onChange={(event) => setRupees(event.target.value)}
          />
        </div>

        <div className="col-6 col-md-2">
          <label className="form-label small" htmlFor={`prep-${categoryId}`}>
            Prep minutes
          </label>
          <input
            id={`prep-${categoryId}`}
            type="number"
            min="1"
            max="120"
            className="form-control form-control-sm"
            required
            value={prepMinutes}
            onChange={(event) => setPrepMinutes(event.target.value)}
          />
        </div>

        <div className="col-6 col-md-2">
          <div className="form-check">
            <input
              className="form-check-input"
              type="checkbox"
              id={`veg-${categoryId}`}
              checked={isVeg}
              onChange={(event) => setIsVeg(event.target.checked)}
            />
            <label className="form-check-label small" htmlFor={`veg-${categoryId}`}>
              Vegetarian
            </label>
          </div>
        </div>

        <div className="col-12 col-md-1 d-flex gap-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={create.isPending}>
            Add
          </button>
        </div>
      </div>

      {create.isError && (
        <p className="small text-danger mt-2 mb-0">That item could not be added.</p>
      )}
    </form>
  );
}

function ItemRow({ item, canWrite }: { item: MenuItem; canWrite: boolean }) {
  const availability = useSetItemAvailability();
  const remove = useDeleteMenuItem();

  return (
    <li className="d-flex justify-content-between align-items-center gap-3 py-2 border-bottom">
      <div className="d-flex align-items-center gap-2">
        <DietMark isVeg={item.isVeg} />
        <div>
          <div className={item.isAvailable ? '' : 'text-body-tertiary'}>{item.name}</div>
          <div className="small text-body-secondary">{formatPaise(item.pricePaise)}</div>
        </div>
      </div>

      <div className="d-flex align-items-center gap-3">
        <div className="form-check form-switch mb-0">
          <input
            className="form-check-input"
            type="checkbox"
            role="switch"
            id={`available-${item.id}`}
            checked={item.isAvailable}
            disabled={availability.isPending}
            onChange={(event) =>
              availability.mutate({ id: item.id, isAvailable: event.target.checked })
            }
          />
          <label className="form-check-label small" htmlFor={`available-${item.id}`}>
            {item.isAvailable ? 'On' : 'Off'}
          </label>
        </div>

        {canWrite && (
          <button
            type="button"
            className="btn btn-link btn-sm text-danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate(item.id)}
          >
            Remove
          </button>
        )}
      </div>
    </li>
  );
}

export default function StaffMenuPage() {
  const { user } = useAuth();
  const menu = useStaffMenu();
  const createCategory = useCreateCategory();
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [categoryName, setCategoryName] = useState('');

  const canWrite = user?.role === 'owner';

  if (menu.isPending) return <ListSkeleton rows={4} />;

  if (menu.isError) {
    return <ErrorState message="The menu did not load." onRetry={() => menu.refetch()} />;
  }

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-3">
        <h1 className="h4 mb-0">Menu</h1>
        {!canWrite && (
          <p className="small text-body-secondary mb-0">
            Your role can switch items on and off but not edit them.
          </p>
        )}
      </div>

      {canWrite && (
        <form
          className="rc-card p-3 mb-4 d-flex flex-wrap gap-2 align-items-end"
          onSubmit={(event) => {
            event.preventDefault();
            createCategory.mutate(
              { name: categoryName.trim(), sortOrder: menu.data.categories.length },
              { onSuccess: () => setCategoryName('') },
            );
          }}
        >
          <div className="flex-grow-1">
            <label className="form-label small" htmlFor="new-category">
              New category
            </label>
            <input
              id="new-category"
              className="form-control form-control-sm"
              required
              maxLength={80}
              value={categoryName}
              onChange={(event) => setCategoryName(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-outline-primary btn-sm" disabled={createCategory.isPending}>
            Add category
          </button>
        </form>
      )}

      {menu.data.categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Add a category first, then put dishes in it."
        />
      ) : (
        <div className="vstack gap-3">
          {menu.data.categories.map((category) => (
            <section className="rc-card p-3" key={category.id}>
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h2 className="h6 mb-0">{category.name}</h2>
                {canWrite && (
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm"
                    onClick={() => setAddingTo(addingTo === category.id ? null : category.id)}
                  >
                    {addingTo === category.id ? 'Close' : 'Add item'}
                  </button>
                )}
              </div>

              <ul className="list-unstyled mb-0">
                {category.items.map((item) => (
                  <ItemRow key={item.id} item={item} canWrite={canWrite} />
                ))}
              </ul>

              {addingTo === category.id && (
                <NewItemForm categoryId={category.id} onDone={() => setAddingTo(null)} />
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
