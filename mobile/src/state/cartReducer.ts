import type { MenuItem, Modifier } from '../api/types';

export type CartLine = {
  key: string;
  menuItemId: number;
  name: string;
  unitPricePaise: number;
  isVeg: boolean;
  quantity: number;
  note: string;
  modifiers: Modifier[];
};

export type CartState = {
  restaurantSlug: string | null;
  lines: CartLine[];
};

export type CartAction =
  | {
      type: 'add';
      restaurantSlug: string;
      item: MenuItem;
      modifiers: Modifier[];
      note?: string;
      quantity?: number;
    }
  | { type: 'increment'; key: string }
  | { type: 'decrement'; key: string }
  | { type: 'remove'; key: string }
  | { type: 'setNote'; key: string; note: string }
  | { type: 'replace'; state: CartState }
  | { type: 'clear' };

export const emptyCart: CartState = { restaurantSlug: null, lines: [] };

export function lineKey(menuItemId: number, modifiers: Modifier[], note: string): string {
  const ids = modifiers.map((modifier) => modifier.id).sort((a, b) => a - b);
  return `${menuItemId}|${ids.join(',')}|${note.trim()}`;
}

export function lineTotalPaise(line: CartLine): number {
  const delta = line.modifiers.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);
  return line.quantity * (line.unitPricePaise + delta);
}

export function cartSubtotalPaise(state: CartState): number {
  return state.lines.reduce((sum, line) => sum + lineTotalPaise(line), 0);
}

export function cartItemCount(state: CartState): number {
  return state.lines.reduce((sum, line) => sum + line.quantity, 0);
}

function withoutEmptyLines(lines: CartLine[]): CartLine[] {
  return lines.filter((line) => line.quantity > 0);
}

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'add': {
      const note = (action.note ?? '').trim();
      const quantity = action.quantity ?? 1;
      const key = lineKey(action.item.id, action.modifiers, note);

      const base =
        state.restaurantSlug === action.restaurantSlug
          ? state
          : { restaurantSlug: action.restaurantSlug, lines: [] };

      const existing = base.lines.find((line) => line.key === key);

      if (existing) {
        return {
          restaurantSlug: action.restaurantSlug,
          lines: base.lines.map((line) =>
            line.key === key ? { ...line, quantity: line.quantity + quantity } : line,
          ),
        };
      }

      return {
        restaurantSlug: action.restaurantSlug,
        lines: [
          ...base.lines,
          {
            key,
            menuItemId: action.item.id,
            name: action.item.name,
            unitPricePaise: action.item.pricePaise,
            isVeg: action.item.isVeg,
            quantity,
            note,
            modifiers: action.modifiers,
          },
        ],
      };
    }

    case 'increment':
      return {
        ...state,
        lines: state.lines.map((line) =>
          line.key === action.key ? { ...line, quantity: line.quantity + 1 } : line,
        ),
      };

    case 'decrement':
      return {
        ...state,
        lines: withoutEmptyLines(
          state.lines.map((line) =>
            line.key === action.key ? { ...line, quantity: line.quantity - 1 } : line,
          ),
        ),
      };

    case 'remove':
      return { ...state, lines: state.lines.filter((line) => line.key !== action.key) };

    case 'setNote': {
      const target = state.lines.find((line) => line.key === action.key);
      if (!target) return state;

      const note = action.note.trim();
      const nextKey = lineKey(target.menuItemId, target.modifiers, note);
      const merging = state.lines.find((line) => line.key === nextKey && line.key !== action.key);

      if (merging) {
        return {
          ...state,
          lines: state.lines
            .filter((line) => line.key !== action.key)
            .map((line) =>
              line.key === nextKey ? { ...line, quantity: line.quantity + target.quantity } : line,
            ),
        };
      }

      return {
        ...state,
        lines: state.lines.map((line) =>
          line.key === action.key ? { ...line, note, key: nextKey } : line,
        ),
      };
    }

    case 'replace':
      return action.state;

    case 'clear':
      return emptyCart;

    default:
      return state;
  }
}

export function toOrderItems(state: CartState) {
  return state.lines.map((line) => ({
    menuItemId: line.menuItemId,
    quantity: line.quantity,
    note: line.note === '' ? null : line.note,
    modifierIds: line.modifiers.map((modifier) => modifier.id),
  }));
}
