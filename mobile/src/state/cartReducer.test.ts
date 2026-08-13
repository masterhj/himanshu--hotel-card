import { describe, expect, it } from 'vitest';
import {
  cartItemCount,
  cartReducer,
  cartSubtotalPaise,
  emptyCart,
  lineKey,
  lineTotalPaise,
  toOrderItems,
} from './cartReducer';
import type { CartState } from './cartReducer';
import type { MenuItem, Modifier } from '../api/types';

const half: Modifier = { id: 91, name: 'Half portion', priceDeltaPaise: -6000 };
const cheese: Modifier = { id: 92, name: 'Extra cheese', priceDeltaPaise: 4000 };

function item(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: 1,
    categoryId: 10,
    name: 'Galouti Kebab',
    description: '',
    pricePaise: 34000,
    imageKey: null,
    isVeg: false,
    spiceLevel: 2,
    prepMinutes: 20,
    isAvailable: true,
    allergens: [],
    modifierGroups: [],
    ...overrides,
  };
}

type AddOverrides = {
  item?: MenuItem;
  modifiers?: Modifier[];
  note?: string;
  quantity?: number;
  restaurantSlug?: string;
};

function add(state: CartState, overrides: AddOverrides = {}) {
  return cartReducer(state, {
    type: 'add',
    restaurantSlug: overrides.restaurantSlug ?? 'kebab-kothi',
    item: overrides.item ?? item(),
    modifiers: overrides.modifiers ?? [],
    note: overrides.note,
    quantity: overrides.quantity,
  });
}

describe('adding to the cart', () => {
  it('adds a line and records the restaurant', () => {
    const state = add(emptyCart);

    expect(state.restaurantSlug).toBe('kebab-kothi');
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].quantity).toBe(1);
    expect(state.lines[0].unitPricePaise).toBe(34000);
  });

  it('merges an identical line instead of duplicating it', () => {
    const state = add(add(emptyCart), { quantity: 2 });

    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].quantity).toBe(3);
  });

  it('keeps lines separate when the modifiers differ', () => {
    const state = add(add(emptyCart), { modifiers: [half] });

    expect(state.lines).toHaveLength(2);
  });

  it('keeps lines separate when the notes differ', () => {
    const state = add(add(emptyCart), { note: 'Less oil' });

    expect(state.lines).toHaveLength(2);
  });

  it('treats notes that differ only by surrounding space as the same line', () => {
    const state = add(add(emptyCart, { note: 'Less oil' }), { note: '  Less oil  ' });

    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].quantity).toBe(2);
  });

  it('clears the cart when a different restaurant is ordered from', () => {
    const state = add(add(emptyCart), { restaurantSlug: 'bay-leaf-bistro' });

    expect(state.restaurantSlug).toBe('bay-leaf-bistro');
    expect(state.lines).toHaveLength(1);
  });

  it('respects an explicit quantity', () => {
    const state = add(emptyCart, { quantity: 4 });

    expect(state.lines[0].quantity).toBe(4);
  });
});

describe('changing quantities', () => {
  it('increments a line', () => {
    const start = add(emptyCart);
    const state = cartReducer(start, { type: 'increment', key: start.lines[0].key });

    expect(state.lines[0].quantity).toBe(2);
  });

  it('decrements a line', () => {
    const start = add(emptyCart, { quantity: 3 });
    const state = cartReducer(start, { type: 'decrement', key: start.lines[0].key });

    expect(state.lines[0].quantity).toBe(2);
  });

  it('drops a line when the last one is removed by decrementing', () => {
    const start = add(emptyCart);
    const state = cartReducer(start, { type: 'decrement', key: start.lines[0].key });

    expect(state.lines).toHaveLength(0);
  });

  it('removes a line outright', () => {
    const start = add(emptyCart, { quantity: 5 });
    const state = cartReducer(start, { type: 'remove', key: start.lines[0].key });

    expect(state.lines).toHaveLength(0);
  });

  it('ignores a quantity change for a line that is not there', () => {
    const start = add(emptyCart);
    const state = cartReducer(start, { type: 'increment', key: 'no-such-key' });

    expect(state.lines[0].quantity).toBe(1);
  });
});

describe('notes', () => {
  it('sets a note and re-keys the line', () => {
    const start = add(emptyCart);
    const state = cartReducer(start, {
      type: 'setNote',
      key: start.lines[0].key,
      note: 'No coriander',
    });

    expect(state.lines[0].note).toBe('No coriander');
    expect(state.lines[0].key).toBe(lineKey(1, [], 'No coriander'));
  });

  it('merges into an existing line when a note makes two lines identical', () => {
    const start = add(add(emptyCart, { note: 'No coriander' }), { note: 'Extra spicy' });
    const target = start.lines.find((line) => line.note === 'Extra spicy');

    const state = cartReducer(start, {
      type: 'setNote',
      key: target?.key ?? '',
      note: 'No coriander',
    });

    expect(state.lines).toHaveLength(1);
    expect(state.lines[0].quantity).toBe(2);
  });

  it('leaves the cart alone when the line is gone', () => {
    const start = add(emptyCart);
    const state = cartReducer(start, { type: 'setNote', key: 'missing', note: 'Anything' });

    expect(state).toBe(start);
  });
});

describe('clearing and replacing', () => {
  it('clears everything', () => {
    const state = cartReducer(add(emptyCart), { type: 'clear' });

    expect(state).toEqual(emptyCart);
  });

  it('replaces the whole state', () => {
    const replacement = add(emptyCart, { quantity: 2 });
    const state = cartReducer(emptyCart, { type: 'replace', state: replacement });

    expect(state).toBe(replacement);
  });
});

describe('totals', () => {
  it('prices a line including its modifiers', () => {
    const state = add(emptyCart, { modifiers: [half, cheese], quantity: 2 });

    expect(lineTotalPaise(state.lines[0])).toBe(2 * (34000 - 6000 + 4000));
  });

  it('sums the whole cart', () => {
    const state = add(add(emptyCart, { quantity: 2 }), {
      item: item({ id: 2, name: 'Sheermal', pricePaise: 8000 }),
      quantity: 3,
    });

    expect(cartSubtotalPaise(state)).toBe(2 * 34000 + 3 * 8000);
    expect(cartItemCount(state)).toBe(5);
  });

  it('counts an empty cart as zero', () => {
    expect(cartSubtotalPaise(emptyCart)).toBe(0);
    expect(cartItemCount(emptyCart)).toBe(0);
  });
});

describe('converting to an order', () => {
  it('sends ids, quantities and notes but never prices', () => {
    const state = add(emptyCart, { modifiers: [half], note: 'Less oil', quantity: 2 });
    const [line] = toOrderItems(state);

    expect(line).toEqual({
      menuItemId: 1,
      quantity: 2,
      note: 'Less oil',
      modifierIds: [91],
    });
    expect(JSON.stringify(line)).not.toContain('aise');
  });

  it('sends a null note when none was given', () => {
    expect(toOrderItems(add(emptyCart))[0].note).toBeNull();
  });
});

describe('line keys', () => {
  it('does not depend on the order modifiers were chosen in', () => {
    expect(lineKey(1, [half, cheese], '')).toBe(lineKey(1, [cheese, half], ''));
  });

  it('separates different items', () => {
    expect(lineKey(1, [], '')).not.toBe(lineKey(2, [], ''));
  });
});
