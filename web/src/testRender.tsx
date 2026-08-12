import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AuthProvider } from './state/AuthProvider';
import { CartProvider } from './state/CartProvider';
import type { Session } from './api/types';

export function mockApi(routes: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const match = Object.keys(routes).find((pattern) => url.includes(pattern));

      if (!match) {
        return new Response(
          JSON.stringify({ error: { code: 'NOT_FOUND', message: `No stub for ${url}` } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify(routes[match]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
}

function Providers({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CartProvider>{children}</CartProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export function renderPage(ui: ReactElement, route = '/') {
  return render(
    <Providers>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </Providers>,
  );
}

export function renderInSession(ui: ReactElement, session: Session) {
  return render(
    <Providers>
      <MemoryRouter initialEntries={[`/s/${session.id}/page`]}>
        <Routes>
          <Route
            path="/s/:sessionId"
            element={<Outlet context={{ session, sessionId: session.id }} />}
          >
            <Route path="page" element={ui} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Providers>,
  );
}

export const testSession: Session = {
  id: 42,
  openedAt: '2026-08-13T12:00:00.000Z',
  closedAt: null,
  table: { id: 7, label: 'T7' },
  restaurant: { id: 1, name: 'Kebab Kothi', slug: 'kebab-kothi' },
};
