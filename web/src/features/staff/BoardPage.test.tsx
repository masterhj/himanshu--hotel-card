import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import BoardPage from './BoardPage';
import { mockApi, renderPage } from '../../testRender';
import type { Board } from '../../api/types';

vi.mock('../../lib/socket', () => ({
  useRestaurantEvents: () => undefined,
  useSessionEvents: () => undefined,
  ORDER_PLACED: 'order:placed',
  ORDER_UPDATED: 'order:updated',
  SESSION_CLOSED: 'session:closed',
}));

const board: Board = {
  tables: [
    {
      tableLabel: 'T7',
      orders: [
        {
          id: 5104,
          restaurantId: 1,
          sessionId: 42,
          tableLabel: 'T7',
          status: 'placed',
          subtotalPaise: 64000,
          taxPaise: 3200,
          taxRateBps: 500,
          totalPaise: 67200,
          placedAt: '2026-08-13T13:09:44.000Z',
          acceptedAt: null,
          preparingAt: null,
          readyAt: null,
          servedAt: null,
          cancelledAt: null,
          cancellationReason: null,
          items: [
            {
              id: 1,
              menuItemId: 4411,
              itemName: 'Chicken 65',
              quantity: 2,
              unitPricePaise: 26000,
              note: 'Extra spicy',
              modifiers: [{ modifierId: 271, name: 'Full portion', priceDeltaPaise: 0 }],
            },
          ],
        },
      ],
    },
  ],
  today: { revenuePaise: 4820000, orderCount: 63, medianPrepMinutes: 21 },
};

function renderBoard() {
  return renderPage(
    <Routes>
      <Route path="/" element={<BoardPage />} />
    </Routes>,
  );
}

describe('BoardPage', () => {
  it("shows today's three numbers and the open tickets", async () => {
    mockApi({ '/api/staff/orders': board, '/api/auth/refresh': { accessToken: 'test-token' } });

    renderBoard();

    await waitFor(() => expect(screen.getByText('₹48,200')).toBeDefined());
    expect(screen.getByText('63')).toBeDefined();
    expect(screen.getByText('21 min')).toBeDefined();

    expect(screen.getByText('Table T7')).toBeDefined();
    expect(screen.getByText('Chicken 65')).toBeDefined();
    expect(screen.getByText('Note: Extra spicy')).toBeDefined();
  });

  it('says so plainly when nothing is cooking', async () => {
    mockApi({
      '/api/staff/orders': { tables: [], today: { revenuePaise: 0, orderCount: 0, medianPrepMinutes: null } },
      '/api/auth/refresh': { accessToken: 'test-token' },
    });

    renderBoard();

    await waitFor(() => expect(screen.getByText('No open orders')).toBeDefined());
    expect(screen.getByText('No data yet')).toBeDefined();
  });
});
