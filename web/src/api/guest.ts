import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import type {
  Bill,
  Cuisine,
  Menu,
  Order,
  Page,
  Restaurant,
  RestaurantDetail,
  Review,
  Session,
  TableResolution,
} from './types';

export type DiscoveryFilters = {
  q: string;
  cuisine: string;
  veg: boolean;
  priceBands: number[];
};

function discoveryQuery(filters: DiscoveryFilters, cursor?: string) {
  const params = new URLSearchParams({ limit: '12' });

  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.cuisine) params.set('cuisine', filters.cuisine);
  if (filters.veg) params.set('veg', 'true');
  if (filters.priceBands.length) params.set('priceBand', [...filters.priceBands].sort().join(','));
  if (cursor) params.set('cursor', cursor);

  return params.toString();
}

export function useRestaurants(filters: DiscoveryFilters) {
  return useInfiniteQuery({
    queryKey: ['restaurants', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiFetch<Page<Restaurant>>(`/api/restaurants?${discoveryQuery(filters, pageParam)}`),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useCuisines() {
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: () => apiFetch<{ data: Cuisine[] }>('/api/cuisines'),
    staleTime: 10 * 60 * 1000,
  });
}

export function useRestaurant(slug: string) {
  return useQuery({
    queryKey: ['restaurant', slug],
    queryFn: () => apiFetch<RestaurantDetail>(`/api/restaurants/${slug}`),
  });
}

export function useMenu(slug: string | undefined) {
  return useQuery({
    queryKey: ['menu', slug],
    queryFn: () => apiFetch<Menu>(`/api/restaurants/${slug}/menu`),
    enabled: Boolean(slug),
  });
}

export function useReviews(slug: string) {
  return useQuery({
    queryKey: ['reviews', slug],
    queryFn: () => apiFetch<{ data: Review[] }>(`/api/restaurants/${slug}/reviews?limit=8`),
  });
}

export function useTableResolution(qrToken: string) {
  return useQuery({
    queryKey: ['table', qrToken],
    queryFn: () => apiFetch<TableResolution>(`/api/tables/${qrToken}`),
    retry: false,
  });
}

export function useSession(sessionId: number) {
  return useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => apiFetch<Session>(`/api/sessions/${sessionId}`),
  });
}

export function useSessionOrders(sessionId: number) {
  return useQuery({
    queryKey: ['sessionOrders', sessionId],
    queryFn: () => apiFetch<{ data: Order[] }>(`/api/sessions/${sessionId}/orders`),
  });
}

export function useBill(sessionId: number) {
  return useQuery({
    queryKey: ['bill', sessionId],
    queryFn: () => apiFetch<Bill>(`/api/sessions/${sessionId}/bill`),
  });
}

type PlaceOrderInput = {
  idempotencyKey: string;
  items: { menuItemId: number; quantity: number; note: string | null; modifierIds: number[] }[];
};

export function usePlaceOrder(sessionId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idempotencyKey, items }: PlaceOrderInput) =>
      apiFetch<Order>(`/api/sessions/${sessionId}/orders`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: { items },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessionOrders', sessionId] });
      queryClient.invalidateQueries({ queryKey: ['bill', sessionId] });
    },
  });
}

export function useCancelOrder(sessionId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (orderId: number) =>
      apiFetch<Order>(`/api/sessions/${sessionId}/orders/${orderId}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessionOrders', sessionId] });
      queryClient.invalidateQueries({ queryKey: ['bill', sessionId] });
    },
  });
}

export function useSessionReview(sessionId: number) {
  return useQuery({
    queryKey: ['sessionReview', sessionId],
    queryFn: () => apiFetch<Review | null>(`/api/sessions/${sessionId}/review`),
  });
}

export function useCreateReview(sessionId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: { rating: number; body: string }) =>
      apiFetch<Review>(`/api/sessions/${sessionId}/review`, { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sessionReview', sessionId] }),
  });
}
