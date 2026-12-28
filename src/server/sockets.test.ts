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

describe('seats', () => {
  it('never lets someone sit in another player\u2019s seat by copying their id', async () => {
    const alice = await client();
    const bob = await client();
    const created = await call(alice, 'createRoom', { playerId: 'alice-secret', name: 'Alice' });
    let room: any = null;
    bob.on('room', (r) => (room = r));
    expect(await call(bob, 'joinRoom', { code: created.code, playerId: 'bob-secret', name: 'Bob' })).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 100));
    // Bob is told which seat is his, and nobody's secret shows up in the room.
    const bobSeat = room.members.find((m: any) => m.name === 'Bob').id;
    const aliceSeat = room.members.find((m: any) => m.name === 'Alice').id;
    expect(room.you).toBe(bobSeat);
    expect(JSON.stringify(room)).not.toMatch(/secret/);
    // Someone who copies Alice's public id gets a seat of their own, not Alice's.
    const mallory = await client();
    let malloryRoom: any = null;
    mallory.on('room', (r) => (malloryRoom = r));
    expect(await call(mallory, 'joinRoom', { code: created.code, playerId: aliceSeat, name: 'Mallory' })).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(malloryRoom.you).not.toBe(aliceSeat);
    expect(malloryRoom.members).toHaveLength(3);
    // And Alice, reloading with her own key, is back in her seat.
    const alice2 = await client();
    let aliceRoom: any = null;
    alice2.on('room', (r) => (aliceRoom = r));
    expect(await call(alice2, 'joinRoom', { code: created.code, playerId: 'alice-secret', name: 'Alice' })).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(aliceRoom.you).toBe(aliceSeat);
    expect(aliceRoom.hostId).toBe(aliceSeat);
  });
});

describe('finding your running game', () => {
  it('points a player back to their seat, and nobody else', async () => {
    const host = await client();
    const { code } = await call(host, 'createRoom', { playerId: 'resume-host', name: 'Host' });
    await call(host, 'addBot');
    expect(await call(host, 'findMyGame', { playerId: 'resume-host' })).toEqual({ ok: true, game: null }); // still a lobby
    await call(host, 'startGame');
    host.close();
    const back = await client();
    const found = await call(back, 'findMyGame', { playerId: 'resume-host' });
    expect(found.game).toMatchObject({ code, others: [expect.stringContaining('(bot)')] });
    expect(await call(back, 'findMyGame', { playerId: 'stranger' })).toEqual({ ok: true, game: null });
    expect(await call(back, 'findMyGame', null)).toMatchObject({ ok: false });
    expect(await call(back, 'joinRoom', { code, playerId: 'resume-host', name: '' })).toEqual({ ok: true });
  });
});
