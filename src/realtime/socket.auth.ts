import type { Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { verifyAccessToken } from '#shared/security/jwt.js';
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from './events.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/** Handshake auth with the same access token as REST. Error codes are understood by the client. */
export const socketAuth = (socket: AppSocket, next: (err?: Error) => void) => {
  const token = socket.handshake.auth?.['token'] as string | undefined;
  if (!token) return next(new Error('UNAUTHORIZED'));
  try {
    const p = verifyAccessToken(token);
    socket.data.user = {
      id: p.sub,
      fullName: p.name,
      roles: p.roles,
      teamIds: p.teamIds ?? [],
      isAgent: p.roles.some((r) => r !== 'CUSTOMER'),
    };
    socket.data.typingHits = 0;
    socket.data.typingWindow = Date.now();
    next();
  } catch (err) {
    next(new Error(err instanceof jwt.TokenExpiredError ? 'TOKEN_EXPIRED' : 'UNAUTHORIZED'));
  }
};
