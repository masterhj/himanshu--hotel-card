import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import DiscoveryPage from './DiscoveryPage';
import { mockApi, renderPage } from '../../testRender';

const restaurant = {
  id: 29,
  name: 'Hyderabadi Handi',
  slug: 'hyderabadi-handi',
  description: 'Kachi gosht biryani by weight.',
  addressLine: '118 Banjara Hills',
  city: 'Hyderabad',
  phone: '+91 9876543210',
  timezone: 'Asia/Kolkata',
  coverImageKey: null,
  priceBand: 2,
  isPureVeg: false,
  ratingAvg: 4.6,
  ratingCount: 517,
  cuisines: [{ name: 'Biryani', slug: 'biryani' }],
};

function renderDiscovery() {
  return renderPage(
    <Routes>
      <Route path="/" element={<DiscoveryPage />} />
    </Routes>,
  );
}

describe('DiscoveryPage', () => {
  it('lists restaurants once they load', async () => {
    mockApi({
      '/api/cuisines': { data: [{ name: 'Biryani', slug: 'biryani' }] },
      '/api/restaurants': { data: [restaurant], nextCursor: null },
    });

    renderDiscovery();

    expect(screen.getByLabelText('Loading')).toBeDefined();

    await waitFor(() => expect(screen.getByText('Hyderabadi Handi')).toBeDefined());

    const card = within(screen.getByRole('article'));
    expect(card.getByText('Biryani')).toBeDefined();
    expect(card.getByText('517 reviews')).toBeDefined();
  });

  it('offers a way out when nothing matches', async () => {
    mockApi({
      '/api/cuisines': { data: [] },
      '/api/restaurants': { data: [], nextCursor: null },
    });

    renderDiscovery();

    await waitFor(() =>
      expect(screen.getByText('Nothing matches those filters')).toBeDefined(),
    );
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDefined();
  });

  it('explains itself when the request fails', async () => {
    mockApi({ '/api/cuisines': { data: [] } });

    renderDiscovery();

    await waitFor(() => expect(screen.getByRole('alert')).toBeDefined());
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  });
});
