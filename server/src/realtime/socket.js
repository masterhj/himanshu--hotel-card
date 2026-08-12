import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../lib/tokens.js';
import { logger } from '../lib/logger.js';

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
  });

  io.on('connection', (socket) => {
    const { token, sessionId } = socket.handshake.auth ?? {};

    if (token) {
      try {
        const claims = verifyAccessToken(token);
        socket.join(`restaurant:${claims.restaurantId}`);
        socket.emit('joined', { room: `restaurant:${claims.restaurantId}` });
      } catch {
        logger.warn({ socketId: socket.id }, 'socket presented an unusable access token');
      }
      return;
    }

    if (sessionId) {
      socket.join(`session:${Number(sessionId)}`);
      socket.emit('joined', { room: `session:${Number(sessionId)}` });
    }
  });

  return io;
}

export function emitToRestaurant(restaurantId, event, payload) {
  io?.to(`restaurant:${restaurantId}`).emit(event, payload);
}

export function emitToSession(sessionId, event, payload) {
  io?.to(`session:${sessionId}`).emit(event, payload);
}

export async function closeRealtime() {
  if (!io) return;

  await io.close();
  io = null;
}
