export type Modifier = { id: number; name: string; priceDeltaPaise: number };

export type ModifierGroup = {
  id: number;
  name: string;
  minSelect: number;
  maxSelect: number;
  modifiers: Modifier[];
};

export type Allergen = { name: string; slug: string };

export type MenuItem = {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  pricePaise: number;
  imageKey: string | null;
  isVeg: boolean;
  spiceLevel: number;
  prepMinutes: number;
  isAvailable: boolean;
  allergens: Allergen[];
  modifierGroups: ModifierGroup[];
};

export type MenuCategory = { id: number; name: string; sortOrder: number; items: MenuItem[] };

export type Menu = { categories: MenuCategory[] };

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'rejected'
  | 'cancelled';

export type OrderItem = {
  id: number;
  itemName: string;
  quantity: number;
  unitPricePaise: number;
  note: string | null;
  modifiers: { modifierId: number; name: string; priceDeltaPaise: number }[];
};

export type Order = {
  id: number;
  sessionId: number;
  tableLabel: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  placedAt: string;
  cancellationReason: string | null;
  items: OrderItem[];
};

export type TableResolution = {
  restaurant: { id: number; name: string; slug: string; timezone: string };
  table: { id: number; label: string; seats: number; status: 'free' | 'occupied' };
  session: { id: number; openedAt: string } | null;
};
