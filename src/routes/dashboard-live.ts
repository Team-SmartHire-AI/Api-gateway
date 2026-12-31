import { Socket } from 'node:net';
import type { Server } from 'node:http';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { API_ROUTES } from '../constants/index.js';

export function attachDashboardLive(server: Server, target: string, origins: string[]) {
  const proxy = createProxyMiddleware({
    target,
    changeOrigin: true,
    on: {
      proxyReqWs: (req) => {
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
      !(socket instanceof Socket) ||
      req.url !== API_ROUTES.CANDIDATE_DASHBOARD + '/live' ||
      !req.headers.origin ||
      !origins.includes(req.headers.origin)
    ) {
      socket.destroy();
      return;
    }
    proxy.upgrade(req, socket, head);
  });
}
