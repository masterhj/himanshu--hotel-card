import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';
import { ApiError, apiFetch } from '../api/client';
import type { Menu, MenuItem, Modifier } from '../api/types';
import { formatDeltaPaise, formatPaise } from '../lib/money';
import { useCart } from '../state/CartProvider';
import { cartItemCount, cartSubtotalPaise } from '../state/cartReducer';
import { colors, spacing } from '../theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Menu'>;

function DietMark({ isVeg }: { isVeg: boolean }) {
  const tone = isVeg ? colors.veg : colors.nonVeg;

  return (
    <View
      accessibilityLabel={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      style={[styles.dietMark, { borderColor: tone }]}
    >
      <View style={[styles.dietDot, { backgroundColor: tone }]} />
    </View>
  );
}

function ItemRow({
  item,
  onAdd,
}: {
  item: MenuItem;
  onAdd: (item: MenuItem, modifiers: Modifier[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Record<number, number[]>>({});

  const start = () => {
    setSelected(
      Object.fromEntries(
        item.modifierGroups.map((group) => [
          group.id,
          group.minSelect > 0 && group.modifiers.length > 0 ? [group.modifiers[0].id] : [],
        ]),
      ),
    );
    setOpen(true);
  };

  const toggle = (groupId: number, modifierId: number, maxSelect: number) => {
    setSelected((current) => {
      const picked = current[groupId] ?? [];
      if (picked.includes(modifierId)) {
        return { ...current, [groupId]: picked.filter((id) => id !== modifierId) };
      }
      if (maxSelect === 1) return { ...current, [groupId]: [modifierId] };
      if (picked.length >= maxSelect) return current;
      return { ...current, [groupId]: [...picked, modifierId] };
    });
  };

  const chosen = item.modifierGroups.flatMap((group) =>
    group.modifiers.filter((modifier) => (selected[group.id] ?? []).includes(modifier.id)),
  );

  const invalid = item.modifierGroups.find((group) => {
    const picked = (selected[group.id] ?? []).length;
    return picked < group.minSelect || picked > group.maxSelect;
  });

  const unitPaise =
    item.pricePaise + chosen.reduce((sum, modifier) => sum + modifier.priceDeltaPaise, 0);

  return (
    <View style={[styles.card, !item.isAvailable && styles.cardMuted]}>
      <View style={styles.itemHeader}>
        <View style={styles.itemMain}>
          <View style={styles.itemTitleRow}>
            <DietMark isVeg={item.isVeg} />
            <Text style={styles.itemName}>{item.name}</Text>
          </View>
          {item.description ? <Text style={styles.muted}>{item.description}</Text> : null}
          {item.allergens.length > 0 ? (
            <Text style={styles.small}>
              Contains {item.allergens.map((allergen) => allergen.name.toLowerCase()).join(', ')}
            </Text>
          ) : null}
          <Text style={styles.small}>About {item.prepMinutes} min</Text>
        </View>

        <View style={styles.itemSide}>
          <Text style={styles.price}>{formatPaise(item.pricePaise)}</Text>
          {item.isAvailable ? (
            !open && (
              <Pressable style={styles.smallButton} onPress={start}>
                <Text style={styles.smallButtonText}>Add</Text>
              </Pressable>
            )
          ) : (
            <Text style={styles.small}>Not available</Text>
          )}
        </View>
      </View>

      {open ? (
        <View style={styles.options}>
          {item.modifierGroups.map((group) => (
            <View key={group.id} style={styles.group}>
              <Text style={styles.groupTitle}>
                {group.name} {group.minSelect > 0 ? '(required)' : '(optional)'}
              </Text>
              {group.modifiers.map((modifier) => {
                const picked = (selected[group.id] ?? []).includes(modifier.id);
                return (
                  <Pressable
                    key={modifier.id}
                    style={[styles.option, picked && styles.optionPicked]}
                    onPress={() => toggle(group.id, modifier.id, group.maxSelect)}
                  >
                    <Text style={styles.optionText}>
                      {modifier.name}
                      {modifier.priceDeltaPaise !== 0
                        ? `  ${formatDeltaPaise(modifier.priceDeltaPaise)}`
                        : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}

          <View style={styles.row}>
            <Pressable
              style={[styles.button, invalid && styles.buttonDisabled]}
              disabled={Boolean(invalid)}
              onPress={() => {
                onAdd(item, chosen);
                setOpen(false);
              }}
            >
              <Text style={styles.buttonText}>Add {formatPaise(unitPaise)}</Text>
            </Pressable>
            <Pressable style={styles.linkButton} onPress={() => setOpen(false)}>
              <Text style={styles.linkText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function MenuScreen({ route, navigation }: Props) {
  const { sessionId, restaurantSlug, tableLabel } = route.params;
  const { cart, dispatch } = useCart();

  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setMenu(await apiFetch<Menu>(`/api/restaurants/${restaurantSlug}/menu`));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The menu did not load.');
    }
  }, [restaurantSlug]);

  useEffect(() => {
    load();
  }, [load]);

  const count = cartItemCount(cart);

  if (error) {
    return (
      <View style={styles.centre}>
        <Text style={styles.error}>{error}</Text>
        <Pressable style={styles.button} onPress={load}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!menu) {
    return (
      <View style={styles.centre}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.muted}>Table {tableLabel}</Text>

        {menu.categories.map((category) => (
          <View key={category.id}>
            <Text style={styles.categoryTitle}>{category.name}</Text>
            {category.items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                onAdd={(added, modifiers) =>
                  dispatch({ type: 'add', restaurantSlug, item: added, modifiers })
                }
              />
            ))}
          </View>
        ))}
      </ScrollView>

      <View style={styles.bar}>
        <Text style={styles.barText}>
          {count} {count === 1 ? 'item' : 'items'} · {formatPaise(cartSubtotalPaise(cart))}
        </Text>
        <View style={styles.row}>
          <Pressable
            style={styles.linkButton}
            onPress={() => navigation.navigate('Orders', { sessionId })}
          >
            <Text style={styles.linkText}>Orders</Text>
          </Pressable>
          <Pressable
            style={[styles.button, count === 0 && styles.buttonDisabled]}
            disabled={count === 0}
            onPress={() => navigation.navigate('Cart', { sessionId, restaurantSlug })}
          >
            <Text style={styles.buttonText}>View cart</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xl },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  categoryTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  cardMuted: { opacity: 0.6 },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  itemMain: { flex: 1 },
  itemSide: { alignItems: 'flex-end' },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemName: { fontWeight: '600', color: colors.text, flexShrink: 1 },
  price: { fontWeight: '600', color: colors.text, marginBottom: spacing.sm },
  muted: { color: colors.muted, marginTop: 2 },
  small: { color: colors.muted, fontSize: 12, marginTop: 2 },
  dietMark: {
    width: 14,
    height: 14,
    borderWidth: 1.5,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dietDot: { width: 6, height: 6, borderRadius: 3 },
  options: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.md, paddingTop: spacing.md },
  group: { marginBottom: spacing.md },
  groupTitle: { fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  optionPicked: { borderColor: colors.primary, backgroundColor: '#f6e9e5' },
  optionText: { color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: { backgroundColor: colors.primary, borderRadius: 8, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '600' },
  smallButton: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  smallButtonText: { color: colors.primary, fontWeight: '600' },
  linkButton: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  linkText: { color: colors.primary, fontWeight: '600' },
  bar: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barText: { color: colors.text, fontWeight: '600' },
  error: { color: colors.danger, marginBottom: spacing.md, textAlign: 'center' },
});
