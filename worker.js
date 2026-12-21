// لعبة XO أونلاين - Cloudflare Worker + Durable Object (Lobby واحد للمطابقة والمباريات والشات)
import html from './index.html';

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const rid = () => Math.random().toString(36).slice(2, 10);

function result(b) {
  for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { winner: b[l[0]], line: l };
  return b.every(Boolean) ? { winner: 'draw', line: [] } : null;
}

export class Lobby2 {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.players = new Map(); // id -> {ws, id, name, flag, game}
    this.queue = [];
  }

  send(p, msg) {
    try { p.ws.send(JSON.stringify(msg)); } catch (e) { /* اتصال مغلق */ }
  }

  pushState(g) {
    g.players.forEach(p => this.send(p, { t: 'state', board: g.board, turn: g.turn, over: g.over }));
  }

  leaveGame(p, notify) {
    this.queue = this.queue.filter(x => x !== p);
    const g = p.game;
    if (!g) return;
    p.game = null;
    g.players.forEach(o => {
      if (o !== p && o.game === g) {
        o.game = null;
        if (notify) this.send(o, { t: 'oppLeft' });
      }
    });
  }

  match() {
    while (this.queue.length >= 2) {
      const a = this.queue.shift(), b = this.queue.shift();
      const g = { board: Array(9).fill(''), turn: 'X', over: null, players: [a, b], marks: new Map([[a, 'X'], [b, 'O']]), rematch: new Set() };
      a.game = b.game = g;
      this.send(a, { t: 'match', you: 'X', opp: { name: b.name, flag: b.flag } });
      this.send(b, { t: 'match', you: 'O', opp: { name: a.name, flag: a.flag } });
      this.pushState(g);
    }
  }

  handle(p, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.t === 'find') {
      this.leaveGame(p, true);
      if (!this.queue.includes(p)) this.queue.push(p);
      this.match();
    } else if (m.t === 'cancel') {
      this.leaveGame(p, false);
    } else if (m.t === 'leave') {
      this.leaveGame(p, true);
    } else if (m.t === 'move' && p.game) {
      const g = p.game, mark = g.marks.get(p), i = m.i;
      if (g.over || g.turn !== mark || !Number.isInteger(i) || i < 0 || i > 8 || g.board[i]) return;
      g.board[i] = mark;
      g.over = result(g.board);
      g.turn = mark === 'X' ? 'O' : 'X';
      this.pushState(g);
    } else if (m.t === 'rematch' && p.game) {
      const g = p.game;
      g.rematch.add(p);
      if (g.rematch.size >= 2) {
        g.rematch.clear();
        g.board = Array(9).fill('');
        g.over = null;
        g.turn = 'X';
        g.players.forEach(o => this.send(o, { t: 'rematch' }));
        this.pushState(g);
      } else {
        g.players.forEach(o => { if (o !== p) this.send(o, { t: 'rematchReq' }); });
      }
    } else if (m.t === 'chat' && p.game) {
      const text = String(m.text || '').trim().slice(0, 200);
      if (!text) return;
      p.game.players.forEach(o => this.send(o, { t: 'chat', mine: o === p, text }));
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/visit') {
      const visits = ((await this.ctx.storage.get('visits')) || 0) + 1;
      await this.ctx.storage.put('visits', visits);
      return Response.json({ visits, online: this.players.size });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const id = rid();
    const name = (url.searchParams.get('name') || '').trim().slice(0, 16) ||
      'لاعب' + Math.floor(1000 + Math.random() * 9000);
    const f = (url.searchParams.get('flag') || '').toUpperCase();
    const p = { ws: server, id, name, flag: /^[A-Z]{2}$/.test(f) ? f : 'SA', game: null };
    this.players.set(id, p);
    this.send(p, { t: 'hello', id, online: this.players.size });

    server.addEventListener('message', event => this.handle(p, event.data));
    const cleanup = () => {
      this.leaveGame(p, true);
      this.players.delete(id);
    };
    server.addEventListener('close', cleanup);
    server.addEventListener('error', cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws' || url.pathname === '/visit') {
      const stub = env.LOBBY.get(env.LOBBY.idFromName('lobby'));
      return stub.fetch(request);
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(html, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }
    return new Response('Not found', { status: 404 });
  },
};
