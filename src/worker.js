// Cloudflare Worker: static assets + /ws (multiplayer rooms in one Durable Object)
import { DurableObject } from 'cloudflare:workers';

const COLORS = ['#ff3b3b', '#3b8cff', '#2ecc40', '#ffb000', '#b14bff', '#ff5fcf'];
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      return env.HUB.get(env.HUB.idFromName('hub')).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

export class Hub extends DurableObject {
  rooms = new Map();

  async fetch(req) {
    if (req.headers.get('upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const [cli, srv] = Object.values(new WebSocketPair());
    srv.accept();
    const client = { sock: srv, id: rid(), room: null, name: 'Player' };
    srv.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.onMessage(client, msg);
    });
    srv.addEventListener('close', () => this.leave(client));
    srv.addEventListener('error', () => this.leave(client));
    return new Response(null, { status: 101, webSocket: cli });
  }

  send(sock, obj) {
    try {
      sock.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
    } catch {}
  }

  makeCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c;
    do {
      c = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => A[b % A.length]).join('');
    } while (this.rooms.has(c));
    return c;
  }

  broadcast(room, msg, except) {
    const s = JSON.stringify(msg);
    for (const c of room.clients.values()) if (c !== except) this.send(c.sock, s);
  }

  roomInfo(room) {
    return {
      t: 'room',
      code: room.code,
      url: room.url,
      host: room.host,
      firstTo: room.firstTo,
      over: room.over,
      players: [...room.clients.values()].map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        kills: c.kills,
        deaths: c.deaths,
      })),
    };
  }

  join(client, room) {
    if (room.clients.size >= 6) return this.send(client.sock, { t: 'error', msg: 'Room is full (6 players max)' });
    const used = new Set([...room.clients.values()].map((c) => c.color));
    client.color = COLORS.find((c) => !used.has(c)) || COLORS[0];
    client.kills = 0;
    client.deaths = 0;
    client.room = room;
    room.clients.set(client.id, client);
    this.send(client.sock, { t: 'welcome', id: client.id, color: client.color });
    this.broadcast(room, this.roomInfo(room));
  }

  leave(client) {
    const room = client.room;
    if (!room) return;
    room.clients.delete(client.id);
    client.room = null;
    if (room.clients.size === 0) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.host === client.id) room.host = room.clients.keys().next().value;
    this.broadcast(room, { t: 'left', id: client.id });
    this.broadcast(room, this.roomInfo(room));
  }

  onMessage(client, m) {
    const room = client.room;
    switch (m.t) {
      case 'create': {
        client.name = String(m.name || 'Player').slice(0, 16);
        const code = this.makeCode();
        const r = {
          code,
          url: 'self',
          host: client.id,
          firstTo: Math.max(1, Math.min(99, m.firstTo | 0 || 10)),
          clients: new Map(),
          over: false,
        };
        this.rooms.set(code, r);
        this.join(client, r);
        break;
      }
      case 'join': {
        client.name = String(m.name || 'Player').slice(0, 16);
        const r = this.rooms.get(String(m.code || '').toUpperCase());
        if (!r) return this.send(client.sock, { t: 'error', msg: 'Room not found' });
        this.join(client, r);
        break;
      }
      case 'killed': {
        if (!room || room.over) return;
        client.deaths++;
        const killer = room.clients.get(m.by);
        if (killer && killer !== client) killer.kills++;
        this.broadcast(room, { t: 'kill', victim: client.id, by: m.by, weapon: m.weapon });
        if (killer && killer.kills >= room.firstTo) {
          room.over = true;
          this.broadcast(room, { t: 'over', winner: killer.id });
        }
        this.broadcast(room, this.roomInfo(room));
        break;
      }
      case 'restart': {
        if (!room || room.host !== client.id) return;
        room.over = false;
        for (const c of room.clients.values()) {
          c.kills = 0;
          c.deaths = 0;
        }
        this.broadcast(room, { t: 'restart' });
        this.broadcast(room, this.roomInfo(room));
        break;
      }
      default:
        if (room) {
          m.id = client.id;
          this.broadcast(room, m, client);
        }
    }
  }
}
