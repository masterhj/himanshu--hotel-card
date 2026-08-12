export type Cuisine = { name: string; slug: string };

export type Restaurant = {
  id: number;
  name: string;
  slug: string;
  description: string;
  addressLine: string;
  city: string;
  phone: string;
  timezone: string;
  coverImageKey: string | null;
  priceBand: number;
  isPureVeg: boolean;
  ratingAvg: number;
  ratingCount: number;
  cuisines: Cuisine[];
};

export type OpeningHours = { dayOfWeek: number; opensAt: string; closesAt: string };

export type RestaurantDetail = Restaurant & {
  openingHours: OpeningHours[];
  isOpenNow: boolean;
};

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

export type OrderItemModifier = { modifierId: number; name: string; priceDeltaPaise: number };

export type OrderItem = {
  id: number;
  menuItemId: number;
  itemName: string;
  quantity: number;
  unitPricePaise: number;
  note: string | null;
  modifiers: OrderItemModifier[];
};

export type Order = {
  id: number;
  restaurantId: number;
  sessionId: number;
  tableLabel: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  taxRateBps: number;
  totalPaise: number;
  placedAt: string;
  acceptedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  items: OrderItem[];
};

export type Bill = {
  sessionId: number;
  orders: Order[];
  subtotalPaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalPaise: number;
};

export type TableResolution = {
  restaurant: { id: number; name: string; slug: string; timezone: string };
  table: { id: number; label: string; seats: number; status: 'free' | 'occupied' };
  session: { id: number; openedAt: string } | null;
};

export type Session = {
  id: number;
  openedAt: string;
  closedAt: string | null;
  table: { id: number; label: string };
  restaurant: { id: number; name: string; slug: string };
};

export type Review = { id: number; rating: number; body: string; createdAt: string };

export type StaffRole = 'owner' | 'waiter' | 'kitchen';

export type StaffUser = {
  id: number;
  restaurantId: number;
  name: string;
  email: string;
  role: StaffRole;
};

export type DiningTable = {
  id: number;
  label: string;
  seats: number;
  qrToken: string;
  status: 'free' | 'occupied';
  openSessionId: number | null;
};

export type Board = {
  tables: { tableLabel: string; orders: Order[] }[];
  today: { revenuePaise: number; orderCount: number; medianPrepMinutes: number | null };
};

export type Page<T> = { data: T[]; nextCursor: string | null };
