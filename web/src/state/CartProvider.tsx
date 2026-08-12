import { createContext, useContext, useEffect, useMemo, useReducer } from 'react';
import type { ReactNode } from 'react';
import { cartReducer, emptyCart } from './cartReducer';
import type { CartAction, CartState } from './cartReducer';

const STORAGE_KEY = 'rc.cart.v1';

const CartContext = createContext<{ cart: CartState; dispatch: (action: CartAction) => void } | null>(
  null,
);

function readStoredCart(): CartState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyCart;

    const parsed = JSON.parse(raw) as CartState;
    if (!Array.isArray(parsed.lines)) return emptyCart;

    return parsed;
  } catch {
    return emptyCart;
  }
}

function persistCart(state: CartState): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, dispatch] = useReducer(cartReducer, emptyCart, readStoredCart);

  useEffect(() => {
    persistCart(cart);
  }, [cart]);

  const value = useMemo(() => ({ cart, dispatch }), [cart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside a CartProvider');
  return context;
}
