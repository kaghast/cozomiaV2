'use client';

import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { refreshSession } from '@/lib/api/client';
import { API_PUBLIC_URL } from '@/lib/env';

export type RealtimeStatus = 'connecting' | 'live' | 'reconnecting' | 'denied' | 'off';

/**
 * Socket.IO connection to one API namespace (cookies are sent with the handshake).
 * An expired access token is refreshed once and the socket reconnects. Handlers live in a ref,
 * so callers may pass fresh closures every render without reconnecting.
 */
export function useRealtime(namespace: '/chat' | '/inbox' | '/user' | '/visitor', handlers: Record<string, (payload: never) => void>, enabled = true, auth?: Record<string, string>) {
  const authKey = auth ? JSON.stringify(auth) : '';
  const [status, setStatus] = useState<RealtimeStatus>(enabled ? 'connecting' : 'off');
  const socketRef = useRef<Socket | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) {
      setStatus('off');
      return;
    }
    const socket = io(`${API_PUBLIC_URL}${namespace}`, { withCredentials: true, transports: ['websocket', 'polling'], ...(authKey ? { auth: JSON.parse(authKey) as Record<string, string> } : {}) });
    socketRef.current = socket;
    let refreshed = false;
    socket.on('connect', () => setStatus('live'));
    socket.on('error:auth', async ({ code }: { code: string }) => {
      if (code === 'FORBIDDEN' || code === 'NO_CONVERSATION' || code === 'INVALID_VISITOR') return setStatus('denied');
      setStatus('reconnecting');
      if (!refreshed && (await refreshSession())) {
        refreshed = true;
        socket.connect();
      } else setStatus('denied');
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect' && reason !== 'io client disconnect') setStatus('reconnecting');
    });
    socket.onAny((event: string, payload: unknown) => {
      if (event !== 'error:auth') handlersRef.current[event]?.(payload as never);
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [namespace, enabled, authKey]);

  return { status, emit: (event: string, payload?: unknown) => socketRef.current?.emit(event, payload) };
}
