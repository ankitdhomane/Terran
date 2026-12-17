// Terran game server: serves the web app and runs games over socket.io.
// Works the same on the internet or on a home wifi network.

import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type { ClientToServer, ServerToClient } from '../shared/protocol';
import { attachGameServer } from './sockets';

const PORT = Number(process.env.PORT ?? 3000);
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../dist');

const app = express();
app.get('/health', (_req, res) => res.send('ok'));
app.use(express.static(dist));
app.get(/^\/(?!socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));

const http = createServer(app);
const io = new Server<ClientToServer, ServerToClient>(http, { cors: { origin: true } });

const rooms = attachGameServer(io);

setInterval(() => rooms.sweep(), 10 * 60_000).unref();

http.listen(PORT, '0.0.0.0', () => {
  console.log(`Terran is running on port ${PORT}.`);
  console.log(`  On this computer:   http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  On your wifi:       http://${a.address}:${PORT}`);
    }
  }
});
