import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import type { Board, DiningTable, Menu, MenuItem, Order, OrderStatus, Session } from './types';

export function useBoard(enabled = true) {
  return useQuery({
    queryKey: ['board'],
    queryFn: () => apiFetch<Board>('/api/staff/orders', { auth: true }),
    refetchInterval: 30_000,
    enabled,
  });
}

export function useTransitionOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ orderId, to, reason }: { orderId: number; to: OrderStatus; reason?: string }) =>
      apiFetch<Order>(`/api/staff/orders/${orderId}/transition`, {
        method: 'POST',
        auth: true,
        body: { to, ...(reason ? { reason } : {}) },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['board'] }),
  });
}

export function useStaffMenu() {
  return useQuery({
    queryKey: ['staffMenu'],
    queryFn: () => apiFetch<Menu>('/api/staff/menu', { auth: true }),
  });
}

function useMenuMutation<TInput, TResult>(
  request: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: request,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staffMenu'] }),
  });
}

export type MenuItemInput = {
  categoryId: number;
  name: string;
  description: string;
  pricePaise: number;
  isVeg: boolean;
  spiceLevel: number;
  prepMinutes: number;
  isAvailable: boolean;
  allergens: string[];
};

export function useCreateMenuItem() {
  return useMenuMutation((input: MenuItemInput) =>
    apiFetch<MenuItem>('/api/staff/menu/items', { method: 'POST', auth: true, body: input }),
  );
}

export function useUpdateMenuItem() {
  return useMenuMutation(({ id, ...input }: MenuItemInput & { id: number }) =>
    apiFetch<MenuItem>(`/api/staff/menu/items/${id}`, {
      method: 'PATCH',
      auth: true,
      body: input,
    }),
  );
}

export function useSetItemAvailability() {
  return useMenuMutation(({ id, isAvailable }: { id: number; isAvailable: boolean }) =>
    apiFetch<MenuItem>(`/api/staff/menu/items/${id}/availability`, {
      method: 'PATCH',
      auth: true,
      body: { isAvailable },
    }),
  );
}

export function useDeleteMenuItem() {
  return useMenuMutation((id: number) =>
    apiFetch<void>(`/api/staff/menu/items/${id}`, { method: 'DELETE', auth: true }),
  );
}

export function useCreateCategory() {
  return useMenuMutation((input: { name: string; sortOrder: number }) =>
    apiFetch<{ id: number }>('/api/staff/menu/categories', {
      method: 'POST',
      auth: true,
      body: input,
    }),
  );
}

export function useTables() {
  return useQuery({
    queryKey: ['tables'],
    queryFn: () => apiFetch<{ data: DiningTable[] }>('/api/staff/tables', { auth: true }),
  });
}

function useTableMutation<TInput, TResult>(request: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['board'] });
    },
  });
}

export function useCreateTable() {
  return useTableMutation((input: { label: string; seats: number }) =>
    apiFetch<DiningTable>('/api/staff/tables', { method: 'POST', auth: true, body: input }),
  );
}

export function useRotateQrToken() {
  return useTableMutation((id: number) =>
    apiFetch<DiningTable>(`/api/staff/tables/${id}/qr`, { method: 'POST', auth: true }),
  );
}

export function useDeleteTable() {
  return useTableMutation((id: number) =>
    apiFetch<void>(`/api/staff/tables/${id}`, { method: 'DELETE', auth: true }),
  );
}

export function useOpenSession() {
  return useTableMutation((tableId: number) =>
    apiFetch<Session>('/api/staff/sessions', { method: 'POST', auth: true, body: { tableId } }),
  );
}

export function useCloseSession() {
  return useTableMutation((sessionId: number) =>
    apiFetch<Session>(`/api/staff/sessions/${sessionId}/close`, { method: 'POST', auth: true }),
  );
}
