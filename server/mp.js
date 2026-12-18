// Servidor multiplayer do Porto Mangueira / Battle Boys (WebSocket com a biblioteca "ws").
// - salas (?sala=nome): cada grupo de amigos joga na sua; até 16 por sala
// - o servidor guarda o último estado de cada jogador e manda um "retrato" (snapshot) da sala 15x por segundo
// - tiros, acertos, mortes, emotes e chat passam pelo servidor, com limites para ninguém travar a sala
// - [online3] reconexão: o cliente manda um "tok" secreto; se a conexão cair e voltar, ele volta com o MESMO id
//   (os outros não veem "saiu/entrou", a carona continua) e a conexão velha (fantasma) é derrubada na hora
// - [online3] segurança: dano por segundo limitado, morto não acerta ninguém, quem está dentro de loja não leva tiro,
//   "quem matou" é decidido pelo servidor (último que acertou), dados dos tiros conferidos, flood derruba a conexão
// - batimento (ping) a cada 8 s: quem caiu sem avisar sai da sala
import { WebSocketServer } from 'ws';

const COLORS = ['#25f4ee', '#fe2c55', '#ffd60a', '#30d158', '#bf5af2', '#ff9f0a', '#64d2ff', '#ff6482', '#a3e635', '#f472b6', '#f97316', '#38bdf8', '#e879f9', '#facc15', '#4ade80', '#fb7185'];
const MAX_PER_ROOM = 16, MAX_ROOMS = 500, TICK_MS = 1000 / 15, HEARTBEAT_MS = 8000;
const DMG_PER_SEC = 450;              // um jogador não tira mais que isso por segundo de outro (a arma mais forte faz ~230 por tiro)
const MSG_PER_SEC = 160;              // passou disso = flood: conexão derrubada
const EMOS = 8;                       // quantidade de emotes (a lista fica no cliente)
// tira caracteres de controle e os que quebram HTML; o cliente também escapa tudo ao mostrar
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lim = 1e5) => { const x = Number(v); return Number.isFinite(x) ? Math.max(-lim, Math.min(lim, x)) : 0; };
const vec = (o, lim) => (o && typeof o === 'object') ? { x: num(o.x, lim), y: num(o.y, lim), z: num(o.z, lim) } : null;
const pid = s => typeof s === 'string' && /^p\d{1,9}$/.test(s) ? s : null;

export function attachMultiplayer(httpServer, { path = '/ws', seed = 0, log = console.log } = {}) {
  // noServer: só pega as conexões do caminho /ws (o resto, como o socket.io do painel da live, continua funcionando)
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false });
  httpServer.on('upgrade', (req, socket, head) => {
    let p = ''; try { p = new URL(req.url, 'http://x').pathname; } catch {}
    if (p !== path) return;
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  const rooms = new Map(); // nome -> { players: Map(id -> P) }
  let nextId = 1;

  const room = name => { if (!rooms.has(name)) rooms.set(name, { players: new Map() }); return rooms.get(name); };
  const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
  const broadcast = (r, msg, except) => { const s = JSON.stringify(msg); for (const p of r.players.values()) if (p !== except) send(p.ws, s); };
  const pubInfo = p => ({ id: p.id, name: p.name, color: p.color, st: p.st, k: p.kills, d: p.deaths });
  const uniqueName = (r, want, self) => {
    const taken = new Set([...r.players.values()].filter(p => p !== self).map(p => p.name.toLowerCase()));
    if (!taken.has(want.toLowerCase())) return want;
    for (let i = 2; i < 99; i++) { const n = want.slice(0, 15) + ' ' + i; if (!taken.has(n.toLowerCase())) return n; }
    return want;
  };

  wss.on('connection', (ws, req) => {
    let me = null, r = null;
    const rate = { all: 0, st: 0, shot: 0, hit: 0, chat: 0, rtc: 0, ping: 0, emo: 0, t: Date.now() };
    ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', raw => {
      const now = Date.now(); if (now - rate.t > 1000) { for (const k in rate) rate[k] = 0; rate.t = now; }
      if (++rate.all > MSG_PER_SEC) { try { ws.close(1008, 'flood'); } catch {} return; }
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;

      if (m.t === 'join') {
        if (me) return;
        const roomName = clean(m.room, 24).toLowerCase() || 'principal';
        const tok = typeof m.tok === 'string' && /^[a-z0-9]{8,40}$/i.test(m.tok) ? m.tok : null;
        if (!rooms.has(roomName) && rooms.size >= MAX_ROOMS) { send(ws, { t: 'err', msg: 'servidor lotado, tente daqui a pouco' }); return ws.close(); }
        r = room(roomName);
        // [online3] voltou depois de cair: reaproveita o mesmo jogador (id, cor, placar) e derruba a conexão fantasma
        const old = tok && [...r.players.values()].find(p => p.tok === tok);
        if (old) {
          const ghost = old.ws; me = old; me.ws = ws; me.dirty = !!me.st;
          try { ghost.terminate(); } catch {}
          me.name = uniqueName(r, clean(m.name, 18) || me.name, me);
          send(ws, { t: 'welcome', id: me.id, color: me.color, name: me.name, seed, room: roomName, back: true, k: me.kills, d: me.deaths, peers: [...r.players.values()].filter(p => p !== me).map(pubInfo) });
          log(`[online] ${me.name} voltou para a sala "${roomName}"`);
          return;
        }
        if (r.players.size >= MAX_PER_ROOM) { send(ws, { t: 'err', msg: 'sala cheia (máx. 16)' }); if (!r.players.size) rooms.delete(roomName); return ws.close(); }
        const used = new Set([...r.players.values()].map(p => p.color));
        const id = 'p' + nextId++;
        me = { id, ws, tok, name: uniqueName(r, clean(m.name, 18) || 'Jogador'), color: COLORS.find(c => !used.has(c)) || COLORS[nextId % COLORS.length], room: roomName, st: null, dirty: false, kills: 0, deaths: 0, dmg: { t: 0, sum: 0 }, lastHit: null, lastDead: 0 };
        r.players.set(me.id, me);
        send(ws, { t: 'welcome', id: me.id, color: me.color, name: me.name, seed, room: roomName, k: 0, d: 0, peers: [...r.players.values()].filter(p => p !== me).map(pubInfo) });
        broadcast(r, { t: 'join', p: { id: me.id, name: me.name, color: me.color, k: 0, d: 0 } }, me);
        log(`[online] ${me.name} entrou na sala "${roomName}" (${r.players.size} jogando)`);
        return;
      }
      if (!me || me.ws !== ws) return;
      switch (m.t) {
        case 'st': { // estado do jogador (posição, veículo, arma...)
          if (++rate.st > 40) return;
          const s = (m.s && typeof m.s === 'object') ? m.s : {};
          me.st = {
            x: num(s.x, 50000), y: num(s.y, 5000), z: num(s.z, 50000), yaw: num(s.yaw, 100),
            v: s.v ? clean(s.v, 16) : null, vy: num(s.vy, 100), vp: num(s.vp, 10), vr: num(s.vr, 10), vc: s.vc != null ? Math.round(num(s.vc, 0xffffff)) : null, sp: num(s.sp, 300),
            w: clean(s.w, 16), aim: !!s.aim, dead: !!s.dead, sw: !!s.sw, in: !!s.in, hp: Math.round(num(s.hp, 1000)),
            cr: pid(s.cr), dt: s.dt != null ? num(s.dt, 1) : null, rn: s.rn ? 1 : 0, fl: !!s.fl, hero: !!s.hero, // [battle] carona, horário/chuva do anfitrião, voando, modo herói
            sk: s.sk ? clean(s.sk, 12) : null, jet: !!s.jet, bus: !!s.bus, // [online3] forma do herói, jet-ski, passageiro de ônibus
          };
          me.dirty = true; return;
        }
        case 'shot': {
          if (++rate.shot > 30 || me.st?.dead) return;
          const o = vec(m.o, 50000), d = vec(m.d, 2), w = clean(m.w, 16);
          if (!o || !d || !w || !(Math.abs(d.x) + Math.abs(d.y) + Math.abs(d.z) > 0.01)) return;
          broadcast(r, { t: 'shot', id: me.id, o, d, w }, me); return;
        }
        case 'hit': { // quem atirou avisa quem acertou; o servidor confere distância, se estão vivos/na rua e o limite de dano
          if (++rate.hit > 40) return;
          const v = r.players.get(pid(m.to)); if (!v || v === me || !me.st || !v.st) return;
          if (me.st.dead || v.st.dead || v.st.in || me.st.in) return;
          const dist = Math.hypot(me.st.x - v.st.x, me.st.z - v.st.z); if (dist > 450) return;
          if (now - me.dmg.t > 1000) { me.dmg.t = now; me.dmg.sum = 0; }
          const dmg = Math.min(Math.max(0, Math.min(240, num(m.dmg))), DMG_PER_SEC - me.dmg.sum); if (dmg <= 0) return;
          me.dmg.sum += dmg; v.lastHit = { id: me.id, t: now };
          send(v.ws, { t: 'hit', from: me.id, name: me.name, dmg, w: clean(m.w, 16) });
          return;
        }
        case 'dead': { // eu morri: o servidor decide quem leva o abate (o último que me acertou, ou quem me atropelou ali perto)
          if (now - me.lastDead < 2500) return; me.lastDead = now;
          let k = me.lastHit && now - me.lastHit.t < 15000 ? r.players.get(me.lastHit.id) : null;
          if (!k && m.killer) { const nm = clean(m.killer, 18).toLowerCase(); k = [...r.players.values()].find(p => p !== me && p.name.toLowerCase() === nm && p.st && me.st && Math.hypot(p.st.x - me.st.x, p.st.z - me.st.z) < 80) || null; }
          me.lastHit = null; me.deaths++;
          if (k && k !== me) k.kills++;
          broadcast(r, { t: 'kill', killer: k ? k.name : '', kid: k?.id || null, kk: k?.kills ?? 0, victim: me.name, vid: me.id, vd: me.deaths, w: clean(m.w, 16) });
          return;
        }
        case 'chat': {
          if (++rate.chat > 2) return;
          const text = clean(m.text, 140); if (text) broadcast(r, { t: 'chat', id: me.id, name: me.name, color: me.color, text });
          return;
        }
        case 'emo': { // [online3] emote rápido (balão em cima da cabeça)
          if (++rate.emo > 2) return;
          const e = Math.floor(num(m.e, 100)); if (e < 0 || e >= EMOS) return;
          broadcast(r, { t: 'emo', id: me.id, e }); return;
        }
        case 'rtc': { // [battle] sinalização da chamada de voz (WebRTC): só repassa para o outro jogador da mesma sala
          if (++rate.rtc > 60) return;
          const v = r.players.get(pid(m.to)); if (!v || v === me || !m.d || typeof m.d !== 'object') return;
          send(v.ws, { t: 'rtc', from: me.id, d: m.d }); return;
        }
        case 'ping': if (++rate.ping > 5) return; send(ws, { t: 'pong', c: num(m.c, 1e12), s: Date.now() }); return;
        case 'bye': ws._bye = true; try { ws.close(1000, 'bye'); } catch {} return; // saiu de propósito: some na hora para os outros
      }
    });
    ws.on('close', code => {
      if (!me || !r || me.ws !== ws) return; // conexão fantasma substituída pela reconexão: não avisa "saiu"
      const P = me, R = r;
      const sair = () => {
        if (P.ws !== ws || R.players.get(P.id) !== P) return; // voltou nesse meio-tempo
        R.players.delete(P.id); broadcast(R, { t: 'leave', id: P.id });
        log(`[online] ${P.name} saiu da sala "${P.room}" (${R.players.size} jogando)`);
        if (!R.players.size && rooms.get(P.room) === R) rooms.delete(P.room);
      };
      // [online3] caiu sem querer (internet, celular trocou de rede): espera 12 s pela volta com o mesmo "tok" antes de avisar "saiu"
      if (ws._bye || code === 1000 || code === 1001 || code === 1005 || code === 1008 || !P.tok) sair(); else setTimeout(sair, 12000);
    });
    ws.on('error', () => {});
  });

  // retrato da sala: só quem mudou desde o último
  const tick = setInterval(() => {
    for (const r of rooms.values()) {
      const s = []; for (const p of r.players.values()) if (p.dirty && p.st) { s.push([p.id, p.st]); p.dirty = false; }
      if (s.length) broadcast(r, { t: 'snap', ts: Date.now(), s });
    }
  }, TICK_MS);
  // batimento: derruba conexão morta
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch {} } }, HEARTBEAT_MS);
  wss.on('close', () => { clearInterval(tick); clearInterval(beat); });

  return {
    wss,
    count: () => [...rooms.values()].reduce((a, r) => a + r.players.size, 0),
    rooms: () => [...rooms.entries()].map(([n, r]) => ({ sala: n, jogadores: r.players.size })),
  };
}
