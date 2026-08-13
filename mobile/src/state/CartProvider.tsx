import { createContext, useContext, useMemo, useReducer } from 'react';
import type { ReactNode } from 'react';
import { cartReducer, emptyCart } from './cartReducer';
import type { CartAction, CartState } from './cartReducer';

const CartContext = createContext<{
  cart: CartState;
  dispatch: (action: CartAction) => void;
} | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, dispatch] = useReducer(cartReducer, emptyCart);
  const value = useMemo(() => ({ cart, dispatch }), [cart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside a CartProvider');
  return context;
}
