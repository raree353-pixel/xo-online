// لعبة XO أونلاين - سيرفر بدون أي مكتبات خارجية. التشغيل: node server.js
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
const players = new Map(); // id -> {res, name, flag, game}
let queue = [];
const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const rid = () => Math.random().toString(36).slice(2, 10);
const send = (p, msg) => p && p.res.write('data: ' + JSON.stringify(msg) + '\n\n');

function result(b) {
  for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { winner: b[l[0]], line: l };
  return b.every(Boolean) ? { winner: 'draw', line: [] } : null;
}
function pushState(g) {
  g.players.forEach(p => send(p, { t: 'state', board: g.board, turn: g.turn, over: g.over }));
}
function leaveGame(p, notify) {
  queue = queue.filter(x => x !== p);
  const g = p.game; if (!g) return;
  p.game = null;
  g.players.forEach(o => { if (o !== p && o.game === g) { o.game = null; if (notify) send(o, { t: 'oppLeft' }); } });
}
function match() {
  while (queue.length >= 2) {
    const a = queue.shift(), b = queue.shift();
    const g = { board: Array(9).fill(''), turn: 'X', over: null, players: [a, b], marks: new Map([[a, 'X'], [b, 'O']]) };
    a.game = b.game = g;
    send(a, { t: 'match', you: 'X', opp: { name: b.name, flag: b.flag } });
    send(b, { t: 'match', you: 'O', opp: { name: a.name, flag: a.flag } });
    pushState(g);
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') {
    return fs.readFile(path.join(__dirname, 'index.html'), (e, d) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(d); });
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const id = rid();
    const name = (url.searchParams.get('name') || '').trim().slice(0, 16) || 'لاعب' + Math.floor(1000 + Math.random() * 9000);
    const f = (url.searchParams.get('flag') || '').toUpperCase();
    const p = { res, name, flag: /^[A-Z]{2}$/.test(f) ? f : 'SA', game: null };
    players.set(id, p);
    res.write('retry: 2000\n\n'); send(p, { t: 'hello', id, online: players.size });
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => { clearInterval(ping); leaveGame(p, true); players.delete(id); });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = ''; req.on('data', c => { body += c; if (body.length > 2000) req.destroy(); });
    req.on('end', () => {
      res.writeHead(204); res.end();
      let m; try { m = JSON.parse(body); } catch { return; }
      const p = players.get(m.id); if (!p) return;
      if (m.t === 'find') { leaveGame(p, true); queue.push(p); match(); }
      else if (m.t === 'cancel') leaveGame(p, false);
      else if (m.t === 'leave') leaveGame(p, true);
      else if (m.t === 'move' && p.game) {
        const g = p.game, mark = g.marks.get(p), i = m.i;
        if (g.over || g.turn !== mark || !Number.isInteger(i) || i < 0 || i > 8 || g.board[i]) return;
        g.board[i] = mark; g.over = result(g.board); g.turn = mark === 'X' ? 'O' : 'X';
        pushState(g);
      } else if (m.t === 'chat' && p.game) {
        const text = String(m.text || '').trim().slice(0, 200); if (!text) return;
        p.game.players.forEach(o => send(o, { t: 'chat', mine: o === p, text }));
      }
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('XO server on http://localhost:' + PORT));
