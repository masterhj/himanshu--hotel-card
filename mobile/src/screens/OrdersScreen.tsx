import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { ApiError, apiFetch } from '../api/client';
import type { Order, OrderStatus } from '../api/types';
import { formatPaise } from '../lib/money';
import { colors, spacing } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Orders'>;

const POLL_MS = 10_000;

const STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'placed', label: 'Sent' },
  { status: 'accepted', label: 'Accepted' },
  { status: 'preparing', label: 'Cooking' },
  { status: 'ready', label: 'Ready' },
  { status: 'served', label: 'At your table' },
];

const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: 'Placed',
  accepted: 'Accepted',
  preparing: 'Being cooked',
  ready: 'Ready',
  served: 'Served',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

function reachedIndex(order: Order): number {
  return STEPS.findIndex((step) => step.status === order.status);
}

export default function OrdersScreen({ route }: Props) {
  const { sessionId } = route.params;

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await apiFetch<{ data: Order[] }>(`/api/sessions/${sessionId}/orders`);
      setOrders(response.data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Your orders did not load.');
    }
  }, [sessionId]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const cancel = async (orderId: number) => {
    setCancelling(orderId);
    try {
      await apiFetch<Order>(`/api/sessions/${sessionId}/orders/${orderId}/cancel`, {
        method: 'POST',
      });
      await load();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'That order could not be cancelled.',
      );
    } finally {
      setCancelling(null);
    }
  };

  if (!orders && !error) {
    return (
      <View style={styles.centre}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (orders && orders.length === 0) {
    return (
      <View style={styles.centre}>
        <Text style={styles.title}>No orders yet</Text>
        <Text style={styles.muted}>Anything you order will be tracked here.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {(orders ?? []).map((order) => {
        const reached = reachedIndex(order);
        const terminated = order.status === 'cancelled' || order.status === 'rejected';

        return (
          <View key={order.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>Order #{order.id}</Text>
              <Text style={styles.badge}>{STATUS_LABEL[order.status]}</Text>
            </View>

            {!terminated ? (
              <Text style={styles.muted}>
                {STEPS.map((step, index) => (index <= reached ? step.label : null))
                  .filter(Boolean)
                  .join(' → ')}
              </Text>
            ) : order.cancellationReason ? (
              <Text style={styles.muted}>Reason: {order.cancellationReason}</Text>
            ) : null}

            <View style={styles.items}>
              {order.items.map((item) => (
                <Text key={item.id} style={styles.itemLine}>
                  {item.quantity} × {item.itemName}
                  {item.modifiers.length > 0
                    ? ` (${item.modifiers.map((modifier) => modifier.name).join(', ')})`
                    : ''}
                </Text>
              ))}
            </View>

            <View style={styles.rowBetween}>
              <Text style={styles.muted}>Including tax</Text>
              <Text style={styles.price}>{formatPaise(order.totalPaise)}</Text>
            </View>

            {order.status === 'placed' ? (
              <Pressable
                style={styles.cancelButton}
                disabled={cancelling === order.id}
                onPress={() => cancel(order.id)}
              >
                <Text style={styles.cancelText}>
                  {cancelling === order.id ? 'Cancelling...' : 'Cancel this order'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.lg, backgroundColor: colors.background, flexGrow: 1 },
  centre: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  badge: {
    color: colors.primary,
    fontWeight: '600',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    fontSize: 12,
  },
  muted: { color: colors.muted },
  items: { marginVertical: spacing.sm },
  itemLine: { color: colors.text, marginBottom: 2 },
  price: { fontWeight: '600', color: colors.text },
  cancelButton: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 8,
    padding: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  cancelText: { color: colors.danger, fontWeight: '600' },
  error: { color: colors.danger, marginBottom: spacing.md },
});
