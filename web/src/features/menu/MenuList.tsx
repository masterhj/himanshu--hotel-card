import { useState } from 'react';
import type { Menu, MenuItem, Modifier } from '../../api/types';
import { formatPaise } from '../../lib/money';
import { AllergenList, DietMark, SpiceLevel } from '../../components/ItemBadges';
import AddToCartPanel from './AddToCartPanel';

type Props = {
  menu: Menu;
  onAdd?: (item: MenuItem, modifiers: Modifier[], note: string, quantity: number) => void;
};

export default function MenuList({ menu, onAdd }: Props) {
  const [openItemId, setOpenItemId] = useState<number | null>(null);

  return (
    <div className="vstack gap-4">
      {menu.categories.map((category) => (
        <section key={category.id} aria-labelledby={`category-${category.id}`}>
          <h2 className="h5 mb-3" id={`category-${category.id}`}>
            {category.name}
          </h2>

          <div className="vstack gap-2">
            {category.items.map((item) => (
              <article
                className={`rc-card p-3 ${item.isAvailable ? '' : 'opacity-75'}`}
                key={item.id}
              >
                <div className="d-flex justify-content-between align-items-start gap-3">
                  <div className="flex-grow-1">
                    <div className="d-flex align-items-center gap-2 mb-1">
                      <DietMark isVeg={item.isVeg} />
                      <h3 className="h6 mb-0">{item.name}</h3>
                      <SpiceLevel level={item.spiceLevel} />
                    </div>

                    {item.description && (
                      <p className="small text-body-secondary mb-1">{item.description}</p>
                    )}

                    <AllergenList allergens={item.allergens} />

                    <p className="small text-body-tertiary mb-0">
                      About {item.prepMinutes} min
                    </p>
                  </div>

                  <div className="text-end flex-shrink-0">
                    <div className="fw-semibold">{formatPaise(item.pricePaise)}</div>

                    {!item.isAvailable && (
                      <span className="badge text-bg-secondary mt-2">Not available</span>
                    )}

                    {onAdd && item.isAvailable && openItemId !== item.id && (
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm mt-2"
                        onClick={() => setOpenItemId(item.id)}
                      >
                        Add
                      </button>
                    )}
                  </div>
                </div>

                {onAdd && openItemId === item.id && (
                  <AddToCartPanel
                    item={item}
                    onCancel={() => setOpenItemId(null)}
                    onAdd={(modifiers, note, quantity) => {
                      onAdd(item, modifiers, note, quantity);
                      setOpenItemId(null);
                    }}
                  />
                )}
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
