import { Socket } from 'node:net';
import type { Server } from 'node:http';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { API_ROUTES, APP_LIMITS } from '../constants/index';

export function attachDashboardLive(server: Server, target: string, origins: string[]) {
  let draining = false;
  const clients = new Set<Socket>();
  const upgraded = new WeakSet<Socket>();
  const proxy = createProxyMiddleware({
    target,
    changeOrigin: true,
    on: {
      proxyReqWs: (req, _incoming, client) => {
        req.once('upgrade', (_response, upstream) => {
          if (client.destroyed || draining) {
            upstream.destroy();
            return;
          }
          upgraded.add(client);
          client.once('close', () => upstream.destroy());
        });
        client.once('close', () => req.destroy());
        req.removeHeader('cookie');
        req.removeHeader('authorization');
      },
      error: (_err, _req, socket) => {
        socket.destroy();
      },
    },
  });
  server.on('upgrade', (req, socket, head) => {
    if (
      draining ||
      !(socket instanceof Socket) ||
      req.url !== API_ROUTES.CANDIDATE_DASHBOARD + '/live' ||
      !req.headers.origin ||
      !origins.includes(req.headers.origin)
    ) {
      socket.destroy();
      return;
    }
    clients.add(socket);
    socket.once('close', () => clients.delete(socket));
    proxy.upgrade(req, socket, head);
  });

  return function closeDashboardLive() {
    if (draining) return;
    draining = true;
    for (const client of clients) {
      if (!upgraded.has(client)) {
        client.destroy();
        continue;
      }
      // RFC 6455: unmasked server Close frame with status 1001 (going away).
      client.end(Buffer.from([0x88, 0x02, 0x03, 0xe9]));
      const deadline = setTimeout(() => client.destroy(), APP_LIMITS.WS_DRAIN_MS);
      deadline.unref();
      client.once('close', () => clearTimeout(deadline));
    }
  };
}
