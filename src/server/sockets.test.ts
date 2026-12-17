import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { attachGameServer } from './sockets';

let url = '';
let server: Server;
const clients: Socket[] = [];

beforeAll(async () => {
  const http = createServer();
  server = new Server(http);
  attachGameServer(server);
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const c of clients) c.close();
  await server.close();
});

async function client() {
  const c = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  await new Promise<void>((done) => c.on('connect', done));
  return c;
}

/** Sends an event and waits for its ack. */
const call = (c: Socket, event: string, ...args: unknown[]) =>
  new Promise<any>((done) => c.emit(event, ...args, done));

describe('socket server', () => {
  it('survives malformed and ack-less messages', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = await client();
    const junk: unknown[] = [null, 'x', 42, [], { playerId: 7 }, { code: {}, playerId: 'p' }];
    for (const event of ['createRoom', 'joinRoom', 'updateSettings', 'removeBot', 'action']) {
      for (const payload of junk) {
        bad.emit(event, payload); // no ack at all
        bad.emit(event, payload, 'not a function');
        const r = await call(bad, event, payload);
        expect(typeof r.ok).toBe('boolean'); // some junk is still a valid request, e.g. createRoom with a player id
      }
    }
    for (const event of ['listRooms', 'startGame', 'addBot', 'newGame', 'leaveRoom']) bad.emit(event);

    // The server is still up and serving real players.
    const good = await client();
    const created = await call(good, 'createRoom', { playerId: 'host', name: 'Host' });
    expect(created).toMatchObject({ ok: true, code: expect.any(String) });
    expect(await call(good, 'addBot')).toEqual({ ok: true });
    expect(await call(good, 'startGame')).toEqual({ ok: true });
    expect(await call(good, 'action', { type: 'buildRoad', edge: 'x' })).toMatchObject({ ok: false, error: expect.stringContaining('Bad action') });
  });
});
