export const ORDER_STATUSES = [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'served',
  'rejected',
  'cancelled',
];

const TRANSITIONS = {
  placed: {
    accepted: ['kitchen', 'owner'],
    rejected: ['kitchen', 'owner'],
    cancelled: ['guest', 'owner'],
  },
  accepted: {
    preparing: ['kitchen', 'owner'],
    cancelled: ['owner'],
  },
  preparing: {
    ready: ['kitchen', 'owner'],
    cancelled: ['owner'],
  },
  ready: {
    served: ['waiter', 'owner'],
    cancelled: ['owner'],
  },
  served: {},
  rejected: {},
  cancelled: {},
};

const TIMESTAMP_COLUMN = {
  accepted: 'accepted_at',
  preparing: 'preparing_at',
  ready: 'ready_at',
  served: 'served_at',
  rejected: 'cancelled_at',
  cancelled: 'cancelled_at',
};

export function isTerminal(status) {
  return Object.keys(TRANSITIONS[status]).length === 0;
}

export function allowedTransitions(from) {
  return Object.keys(TRANSITIONS[from]);
}

export function edgeExists(from, to) {
  return Object.hasOwn(TRANSITIONS[from], to);
}

export function canTransition(from, to, role) {
  return (TRANSITIONS[from][to] ?? []).includes(role);
}

export function requiresReason(to, role) {
  return to === 'rejected' || (to === 'cancelled' && role !== 'guest');
}

export function timestampColumn(status) {
  return TIMESTAMP_COLUMN[status];
}
