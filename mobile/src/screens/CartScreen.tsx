import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { ApiError, apiFetch } from '../api/client';
import type { Order } from '../api/types';
import { formatPaise } from '../lib/money';
import { useCart } from '../state/CartProvider';
import { cartSubtotalPaise, lineTotalPaise, toOrderItems } from '../state/cartReducer';
import { colors, spacing } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Cart'>;

function newKey() {
  return `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CartScreen({ route, navigation }: Props) {
  const { sessionId } = route.params;
  const { cart, dispatch } = useCart();

  const attemptKey = useRef(newKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const place = async () => {
    setBusy(true);
    setError(null);

    try {
      await apiFetch<Order>(`/api/sessions/${sessionId}/orders`, {
        method: 'POST',
        headers: { 'Idempotency-Key': attemptKey.current },
        body: { items: toOrderItems(cart) },
      });

      attemptKey.current = newKey();
      dispatch({ type: 'clear' });
      navigation.navigate('Orders', { sessionId });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The order did not go through.');
    } finally {
      setBusy(false);
    }
  };

  if (cart.lines.length === 0) {
    return (
      <View style={styles.centre}>
        <Text style={styles.title}>Your cart is empty</Text>
        <Text style={styles.muted}>Add something from the menu and it will show up here.</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {cart.lines.map((line) => (
          <View key={line.key} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.grow}>
                <Text style={styles.itemName}>{line.name}</Text>
                {line.modifiers.length > 0 ? (
                  <Text style={styles.muted}>
                    {line.modifiers.map((modifier) => modifier.name).join(', ')}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.price}>{formatPaise(lineTotalPaise(line))}</Text>
            </View>

            <View style={styles.rowBetween}>
              <View style={styles.stepper}>
                <Pressable
                  style={styles.stepButton}
                  accessibilityLabel={`One fewer ${line.name}`}
                  onPress={() => dispatch({ type: 'decrement', key: line.key })}
                >
                  <Text style={styles.stepText}>−</Text>
                </Pressable>
                <Text style={styles.quantity}>{line.quantity}</Text>
                <Pressable
                  style={styles.stepButton}
                  accessibilityLabel={`One more ${line.name}`}
                  onPress={() => dispatch({ type: 'increment', key: line.key })}
                >
                  <Text style={styles.stepText}>+</Text>
                </Pressable>
              </View>

              <Pressable onPress={() => dispatch({ type: 'remove', key: line.key })}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.bar}>
        <View style={styles.rowBetween}>
          <Text style={styles.muted}>Subtotal</Text>
          <Text style={styles.price}>{formatPaise(cartSubtotalPaise(cart))}</Text>
        </View>
        <Text style={styles.small}>Tax is added when the order is placed.</Text>

        <Pressable style={[styles.button, busy && styles.buttonDisabled]} disabled={busy} onPress={place}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Place order</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  title: { fontSize: 18, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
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
    marginBottom: spacing.sm,
  },
  grow: { flex: 1 },
  itemName: { fontWeight: '600', color: colors.text },
  muted: { color: colors.muted },
  small: { color: colors.muted, fontSize: 12, marginBottom: spacing.sm },
  price: { fontWeight: '600', color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  stepText: { color: colors.text, fontSize: 16 },
  quantity: { color: colors.text, minWidth: 20, textAlign: 'center' },
  remove: { color: colors.danger },
  bar: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.lg,
  },
  button: { backgroundColor: colors.primary, borderRadius: 8, padding: spacing.md, alignItems: 'center' },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '600' },
  error: { color: colors.danger, marginTop: spacing.md },
});
