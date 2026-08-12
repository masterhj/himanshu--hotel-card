import { useMemo, useState } from 'react';
import type { MenuItem, Modifier } from '../../api/types';
import { formatDeltaPaise, formatPaise } from '../../lib/money';

type Props = {
  item: MenuItem;
  onAdd: (modifiers: Modifier[], note: string, quantity: number) => void;
  onCancel: () => void;
};

export default function AddToCartPanel({ item, onAdd, onCancel }: Props) {
  const [selected, setSelected] = useState<Record<number, number[]>>(() =>
    Object.fromEntries(
      item.modifierGroups.map((group) => [
        group.id,
        group.minSelect > 0 && group.modifiers.length > 0 ? [group.modifiers[0].id] : [],
      ]),
    ),
  );
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);

  const chosen = useMemo(() => {
    const byId = new Map(
      item.modifierGroups.flatMap((group) => group.modifiers.map((modifier) => [modifier.id, modifier])),
    );

    return Object.values(selected)
      .flat()
      .map((id) => byId.get(id))
      .filter((modifier): modifier is Modifier => Boolean(modifier));
  }, [item.modifierGroups, selected]);

  const invalidGroup = item.modifierGroups.find((group) => {
    const picked = selected[group.id]?.length ?? 0;
    return picked < group.minSelect || picked > group.maxSelect;
  });

  const unitPaise = item.pricePaise + chosen.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);

  const toggle = (groupId: number, modifierId: number, maxSelect: number) => {
    setSelected((current) => {
      const picked = current[groupId] ?? [];

      if (picked.includes(modifierId)) {
        return { ...current, [groupId]: picked.filter((id) => id !== modifierId) };
      }

      if (maxSelect === 1) return { ...current, [groupId]: [modifierId] };

      if (picked.length >= maxSelect) return current;

      return { ...current, [groupId]: [...picked, modifierId] };
    });
  };

  return (
    <div className="border-top mt-3 pt-3">
      {item.modifierGroups.map((group) => (
        <fieldset className="mb-3" key={group.id}>
          <legend className="form-label small fw-semibold float-none mb-1">
            {group.name}
            <span className="text-body-secondary fw-normal">
              {group.minSelect > 0 ? ' (required)' : ' (optional)'}
              {group.maxSelect > 1 ? `, choose up to ${group.maxSelect}` : ''}
            </span>
          </legend>

          {group.modifiers.map((modifier) => (
            <div className="form-check" key={modifier.id}>
              <input
                className="form-check-input"
                type={group.maxSelect === 1 ? 'radio' : 'checkbox'}
                name={`group-${group.id}`}
                id={`modifier-${modifier.id}`}
                checked={(selected[group.id] ?? []).includes(modifier.id)}
                onChange={() => toggle(group.id, modifier.id, group.maxSelect)}
              />
              <label className="form-check-label" htmlFor={`modifier-${modifier.id}`}>
                {modifier.name}
                {modifier.priceDeltaPaise !== 0 && (
                  <span className="text-body-secondary small">
                    {' '}
                    {formatDeltaPaise(modifier.priceDeltaPaise)}
                  </span>
                )}
              </label>
            </div>
          ))}
        </fieldset>
      ))}

      <div className="mb-3">
        <label className="form-label small fw-semibold" htmlFor={`note-${item.id}`}>
          Note for the kitchen
        </label>
        <input
          id={`note-${item.id}`}
          type="text"
          className="form-control form-control-sm"
          maxLength={200}
          placeholder="Less oil, no coriander..."
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      <div className="d-flex flex-wrap align-items-center gap-2">
        <div className="btn-group btn-group-sm" role="group" aria-label="Quantity">
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => setQuantity((value) => Math.max(1, value - 1))}
            aria-label="One fewer"
          >
            −
          </button>
          <span className="btn btn-outline-secondary disabled" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => setQuantity((value) => Math.min(20, value + 1))}
            aria-label="One more"
          >
            +
          </button>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={Boolean(invalidGroup)}
          onClick={() => onAdd(chosen, note, quantity)}
        >
          Add {formatPaise(unitPaise * quantity)}
        </button>

        <button type="button" className="btn btn-link btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>

      {invalidGroup && (
        <p className="small text-danger mt-2 mb-0">
          Choose {invalidGroup.minSelect} to {invalidGroup.maxSelect} from {invalidGroup.name}.
        </p>
      )}
    </div>
  );
}
