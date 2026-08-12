import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CartPage from './CartPage';
import { mockApi, renderInSession, testSession } from '../../testRender';
import { cartReducer, emptyCart } from '../../state/cartReducer';
import type { MenuItem } from '../../api/types';

const kebab: MenuItem = {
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
};

function seedCart(quantity: number) {
  const state = cartReducer(emptyCart, {
    type: 'add',
    restaurantSlug: 'kebab-kothi',
    item: kebab,
    modifiers: [],
    quantity,
  });

  window.localStorage.setItem('rc.cart.v1', JSON.stringify(state));
}

describe('CartPage', () => {
  it('invites the guest back to the menu when the cart is empty', () => {
    mockApi({});
    renderInSession(<CartPage />, testSession);

    expect(screen.getByText('Your cart is empty')).toBeDefined();
  });

  it('shows each line with its total and lets the quantity change', async () => {
    mockApi({});
    seedCart(2);

    renderInSession(<CartPage />, testSession);

    const line = within(screen.getByRole('listitem'));
    expect(line.getByText('Galouti Kebab')).toBeDefined();
    expect(line.getByText('₹680')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'One more Galouti Kebab' }));

    expect(within(screen.getByRole('listitem')).getByText('₹1,020')).toBeDefined();
  });

  it('removes a line on request', async () => {
    mockApi({});
    seedCart(1);

    renderInSession(<CartPage />, testSession);

    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByText('Your cart is empty')).toBeDefined();
  });

  it('surfaces the reason an order was refused', async () => {
    seedCart(1);
    mockApi({});

    renderInSession(<CartPage />, testSession);
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));

    expect(await screen.findByRole('alert')).toBeDefined();
  });
});
