import { useEffect } from 'react';
import { io } from 'socket.io-client';

export const ORDER_PLACED = 'order:placed';
export const ORDER_UPDATED = 'order:updated';
export const SESSION_CLOSED = 'session:closed';

const EVENTS = [ORDER_PLACED, ORDER_UPDATED, SESSION_CLOSED];

function useRoomEvents(
  key: 'sessionId' | 'token',
  value: number | string | null,
  onChange: () => void,
) {
  useEffect(() => {
    if (value === null || value === '') return;

    const socket = io({
      auth: { [key]: value },
      transports: ['websocket'],
      withCredentials: true,
    });

    for (const event of EVENTS) socket.on(event, onChange);
    socket.io.on('reconnect', onChange);

    return () => {
      socket.disconnect();
    };
  }, [key, value, onChange]);
}

export function useSessionEvents(sessionId: number, onChange: () => void) {
  useRoomEvents('sessionId', Number.isFinite(sessionId) ? sessionId : null, onChange);
}

export function useRestaurantEvents(token: string | null, onChange: () => void) {
  useRoomEvents('token', token, onChange);
}
