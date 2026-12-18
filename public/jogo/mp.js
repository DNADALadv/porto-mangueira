// ONLINE: outros jogadores na mesma cidade (mesmo servidor). Cada um manda a própria posição 20x por segundo;
// os tiros são só efeito na tela dos outros, e quem atirou avisa quem acertou (o dano chega pela rede).
// [online3] interpolação pelo relógio do servidor (sem tremer), reconexão com o mesmo id, chat dentro do jogo,
// emotes, placar (abates/mortes), ping colorido, "ausente", aviso de servidor reiniciado, pose de voo.
import { G, THREE, makeLabel, angleDiff } from './engine.js';
import { buildHuman, animateHuman } from './actors.js';
import { setHeldWeapon, aimGltfHuman } from './models.js';
import { Car } from './vehicles.js';
import { Heli } from './heli.js';
import { Boat } from './boat.js';
import { fxShot } from './weapons.js';

const peers = new Map();
export const EMOTES = ['👋', '😂', '👍', '😡', '💀', '❤️', '🔥', '🎉'];
// ---------- tela inicial: botão que cria o link para o amigo (só no PC de quem hospeda) ----------
const isHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
function setupLinkUI() { for (const sfx of ['', '2']) linkUI(document.getElementById('mpLinkBtn' + sfx), document.getElementById('mpLinkBox' + sfx), sfx); }
function linkUI(btn, box, sfx) {
  if (!btn || !box) return;
  const salaQS = new URLSearchParams(location.search).get('sala');
  if (!isHost) { btn.style.display = 'none'; box.innerHTML = '🌐 Você entrou pelo link do seu amigo' + (salaQS ? ` (sala <b>${esc(salaQS)}</b>)` : '') + '. Digite seu nome e clique em <b>JOGAR</b> — vocês vão se ver na mesma cidade.'; return; }
  const show = url => {
    box.innerHTML = `✅ Link pronto! Mande para o seu amigo:<br><input readonly value="${esc(url)}" style="width:100%;margin:6px 0;padding:8px;border-radius:8px;border:0;font:600 14px Consolas,monospace;text-align:center"><button class="btn ghost" id="mpCopy${sfx}" style="padding:6px 14px;font-size:14px">📋 COPIAR LINK</button><br><small>Deixe o jogo aberto. O link muda se o servidor reiniciar. Seu amigo só abre o link, digita o nome e clica JOGAR.</small>`;
    const cb = document.getElementById('mpCopy' + sfx); cb.onclick = () => { copiar(url); cb.textContent = '✅ COPIADO'; };
  };
  // link público (Render): carrega rápido para o amigo e funciona com o PC desligado
  const PUB = 'https://porto-mangueira.onrender.com/jogo/';
  // [online3] sala própria com um clique: gera um código e já monta o link com ?sala=
  const linkSala = s => PUB + '?sala=' + encodeURIComponent(s);
  const sala0 = salaQS || '';
  box.innerHTML = `🌍 <b>Link do jogo online</b> (rápido, sempre no ar):<br><input readonly id="mpPubIn${sfx}" value="${esc(sala0 ? linkSala(sala0) : PUB)}" style="width:100%;margin:6px 0;padding:8px;border-radius:8px;border:0;font:600 14px Consolas,monospace;text-align:center"><button class="btn ghost" id="mpPub${sfx}" style="padding:6px 14px;font-size:14px">📋 COPIAR</button> <button class="btn ghost" id="mpSala${sfx}" style="padding:6px 14px;font-size:14px">🔒 SALA PRIVADA</button><br><small>Para jogarem juntos, os dois entram pelo mesmo link. "Sala privada" cria um link só de vocês. O botão acima cria um link pelo seu PC (mais lento).</small>`;
  const inp = () => document.getElementById('mpPubIn' + sfx);
  document.getElementById('mpPub' + sfx).onclick = e => { copiar(inp().value); e.target.textContent = '✅ COPIADO'; };
  document.getElementById('mpSala' + sfx).onclick = e => { const s = 'bb' + Math.random().toString(36).slice(2, 7); inp().value = linkSala(s); copiar(inp().value); e.target.textContent = '✅ LINK DA SALA COPIADO'; };
  btn.textContent = '🔗 LINK PELO MEU PC (lento)';
  btn.onclick = async () => {
    btn.disabled = true; box.textContent = '⏳ Criando o link (até 30 segundos)...';
    try { const r = await fetch('/api/mp/tunnel', { method: 'POST' }).then(r => r.json()); if (r.url) show(r.url + (location.search || '')); else box.textContent = '❌ ' + (r.error || 'não deu certo') + ' — tente de novo ou use o JOGAR-ONLINE.bat'; }
    catch { box.textContent = '❌ O servidor não respondeu. O INICIAR.bat está aberto?'; }
    btn.disabled = false;
  };
  fetch('/api/mp/status').then(r => r.json()).then(s => { if (s.url) show(s.url); }).catch(() => {});
  // [battle boys] tela inicial minimalista: o link do online só aparece ao clicar em JOGAR COM AMIGO
  if (sfx === '') { box.hidden = true; btn.textContent = 'JOGAR COM AMIGO'; btn.onclick = () => { box.hidden = !box.hidden; }; }
}
function copiar(t) { try { navigator.clipboard?.writeText(t); } catch {} }
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', setupLinkUI); else setupLinkUI();
// ---------- conexão WebSocket (servidor em server/mp.js, caminho /ws) ----------
// servidor: o mesmo endereço do jogo; dá para trocar com ?servidor=wss://meu-servidor.com/ws • sala: ?sala=nome
const QS = new URLSearchParams(location.search);
const WS_URL = QS.get('servidor') || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const ROOM = (QS.get('sala') || 'principal').replace(/[<>"'`\\]/g, '').trim().slice(0, 24).toLowerCase() || 'principal';
// [online3] semente com que ESTA página montou a cidade (se o servidor reiniciar, ela muda e a cidade dos outros fica diferente)
const SEED_URL = QS.get('servidor') ? QS.get('servidor').replace(/^ws/, 'http').replace(/\/ws\/?$/, '') + '/api/mp/seed' : '/api/mp/seed';
let mySeed = null; fetch(SEED_URL).then(r => r.json()).then(s => { if (s?.seed != null && mySeed == null) mySeed = s.seed; }).catch(() => {});
// [online3] ficha desta página: se a conexão cair e voltar, o servidor devolve o MESMO jogador (sem "saiu/entrou")
const TOK = Array.from(crypto.getRandomValues?.(new Uint8Array(12)) || Array.from({ length: 12 }, () => Math.random() * 256 | 0), b => (b % 36).toString(36)).join('') + Date.now().toString(36);
let sock = null, myId = null, sendT = 0, lastSent = '', lastSendAt = 0, repeatSend = 0, retry = 0, wanted = false, pingT = 0, retryTimer = 0, dropTimer = 0, listT = 0, seedBad = false;
const net = { connected: false, ping: 0, off: null };
const me = { k: 0, d: 0 };
const send = m => { if (sock?.readyState === 1) { sock.send(JSON.stringify(m)); return true; } return false; };

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const idNum = id => parseInt(String(id).replace(/\D/g, ''), 10) || 0;

function makePeer(info) {
  const model = buildHuman({ variant: 'heroi', tint: new THREE.Color(info.color).getHex() }); // [battle] mesmo personagem (tem pose de dirigir/sentar)
  G.scene.add(model.root);
  const p = { id: info.id, name: info.name, color: info.color, model, label: null, labelTxt: '', pos: new THREE.Vector3(), tgt: null, buf: [], yaw: 0, phase: 0, spd: 0, veh: null, vehType: null, dead: false, w: 'pistola', k: info.k || 0, d: info.d || 0, lastArr: Date.now() };
  setLabel(p);
  peers.set(info.id, p); updateList();
  if (info.st) pushState(p, info.st, Date.now());
  return p;
}
// rótulo com o nome (e "ausente"/herói); os rótulos são compartilhados pelo makeLabel, então troca o sprite inteiro
function setLabel(p) {
  const away = Date.now() - p.lastArr > 3500;
  const txt = (p.falando ? '🔊 ' : '') + (p.tgt?.hero ? '⚡ ' : '') + p.name + (p.tgt?.dead ? ' 💀' : '') + (away ? ' (ausente)' : '');
  if (txt === p.labelTxt) return; p.labelTxt = txt;
  if (p.label) p.model.root.remove(p.label);
  p.label = makeLabel(txt, p.color, 'rgba(0,0,0,.65)', 1.0); p.label.position.y = 2.35; p.model.root.add(p.label);
  p.lbase = [p.label.scale.x, p.label.scale.y]; p.lk = 0;
}
// [online3] nome flutuante com tamanho pela distância: de perto pequeno (antes cobria meia tela), de longe legível
function escalaRotulo(p) {
  const cam = G.camera; if (!cam || !p.lbase || !p.label) return;
  const k = Math.max(0.3, Math.min(2.4, cam.position.distanceTo(p.pos) / 16));
  if (Math.abs(k - p.lk) < 0.02) return; p.lk = k;
  p.label.scale.set(p.lbase[0] * k, p.lbase[1] * k, 1);
}
function removePeer(id) {
  const p = peers.get(id); if (!p) return;
  G.scene.remove(p.model.root); if (p.veh) { p.veh.remove ? p.veh.remove() : G.scene.remove(p.veh.model); }
  try { p.model.mixer?.stopAllAction?.(); p.model.mixer?.uncacheRoot?.(p.model.root); } catch {}
  peers.delete(id); updateList();
}
function clearPeers() { for (const id of [...peers.keys()]) removePeer(id); }
// guarda os estados com a hora em que foram criados no servidor (convertida para o relógio daqui):
// o desenho fica um pouco no passado, sempre entre dois estados = movimento liso mesmo com a rede irregular
function pushState(p, st, t) {
  const B = p.buf; if (B.length && t <= B[B.length - 1].t) t = B[B.length - 1].t + 1;
  B.push({ t, st }); if (B.length > 30) B.shift();
  const now = Date.now(), late = Math.max(0, now - t); p.lastArr = now;
  p.jit = p.jit == null ? late : p.jit + (late - p.jit) * (late > p.jit ? 0.25 : 0.03); // sobe rápido, desce devagar
  p.delay = Math.max(100, Math.min(400, 85 + p.jit * 2.2));
  p.tgt = st; if (!p.seen) { p.seen = true; p.pos.set(st.x, st.y, st.z); p.yaw = st.yaw; p.vyaw = st.vy; }
}
// estado no instante rt (posição em _f, ângulos em _ang)
const _f = new THREE.Vector3(), _ang = { yaw: 0, vy: 0, vp: 0, vr: 0 };
const lerpA = (a, b, u) => a + angleDiff(a, b) * u;
function sample(p, rt) {
  const B = p.buf, n = B.length; if (!n) return false;
  let A = B[n - 1].st, Bs = A, u = 0;
  if (rt <= B[0].t) A = Bs = B[0].st;
  else if (rt < B[n - 1].t) { for (let i = n - 1; i > 0; i--) if (B[i - 1].t <= rt) { A = B[i - 1].st; Bs = B[i].st; u = (rt - B[i - 1].t) / Math.max(1, B[i].t - B[i - 1].t); break; } }
  else if (n >= 2) { // [online3] pacote atrasou: continua o movimento por até 120 ms e volta devagar (antes "passava do ponto" e dava tranco)
    const l = B[n - 1], q = B[n - 2], span = l.t - q.t, ex = rt - l.t;
    const e = ex < 120 ? ex : Math.max(0, 240 - ex);
    if (span > 0 && span < 300 && e > 0 && Math.hypot(l.st.x - q.st.x, l.st.z - q.st.z) < 25) { A = q.st; Bs = l.st; u = 1 + e / span; }
  }
  _f.set(A.x + (Bs.x - A.x) * u, A.y + (Bs.y - A.y) * u, A.z + (Bs.z - A.z) * u);
  const ua = Math.min(1, u);
  _ang.yaw = lerpA(A.yaw, Bs.yaw, ua); _ang.vy = lerpA(A.vy || 0, Bs.vy || 0, ua); _ang.vp = (A.vp || 0) + ((Bs.vp || 0) - (A.vp || 0)) * ua; _ang.vr = (A.vr || 0) + ((Bs.vr || 0) - (A.vr || 0)) * ua;
  return true;
}
function setVehicle(p, type, st) {
  const key = type ? type + (st.jet ? ':jet' : '') + ':' + (st.vc ?? '') : null;
  if (p.vehType === key) return;
  if (p.veh) { p.veh.remove ? p.veh.remove() : G.scene.remove(p.veh.model); p.veh = null; }
  p.vehType = key; p.vyaw = st.vy || 0;
  if (!type) return;
  try {
    if (type === 'heli') p.veh = new Heli(st.x, st.z, st.y, st.vy || 0);
    else if (type === 'boat') {
      p.veh = new Boat(st.x, st.z, st.vy || 0, st.vc ?? undefined);
      if (st.jet) { p.veh.jet = true; p.veh.T = { l: 3.3, w: 1.2, h: 1.1, max: 44, name: 'Jet-ski', bike: false }; p.veh.radius = 1.8; } // [online3] jet-ski aparece como jet-ski (antes virava lancha)
    }
    else p.veh = new Car(type, st.x, st.z, st.vy || 0, { color: st.vc ?? undefined });
    p.veh.remote = true;
  } catch (e) { console.warn('[online] veículo', type, e); p.veh = null; }
}
// ---------- lista de jogadores (canto direito) ----------
function updateList() {
  updateList0();
  const el = document.getElementById('mpList');
  document.body.style.setProperty('--mpH', el && el.innerHTML ? el.offsetHeight + 8 + 'px' : '0px');
}
function hostId() { let h = myId; for (const id of peers.keys()) if (idNum(id) < idNum(h)) h = id; return h; }
function updateList0() {
  const el = document.getElementById('mpList'); if (!el) return;
  if (!wanted) { el.innerHTML = ''; return; }
  const aviso = seedBad ? '<br><b style="color:#ffd60a">⚠ o servidor reiniciou — aperte F5 para ver a mesma cidade</b>' : '';
  if (!net.connected) { el.innerHTML = '<b style="color:#ff6b6b">🌐 ONLINE desconectado</b><br><small>tentando reconectar…</small>' + aviso; return; }
  const sala = ROOM !== 'principal' ? ` • sala <b>${esc(ROOM)}</b>` : '';
  const pc = net.ping < 90 ? '#30d158' : net.ping < 200 ? '#ffd60a' : '#ff6b6b';
  const ping = net.ping ? ` • <span style="color:${pc}">${net.ping} ms</span>` : '';
  if (!peers.size) { el.innerHTML = `<b>🌐 ONLINE</b> • só você${sala}${ping}<br><small>${isHost ? 'P (pausa) → JOGAR COM AMIGO cria o link' : 'esperando o amigo…'}</small>` + aviso; return; }
  const h = hostId(), kd = (k, d) => `<small style="opacity:.75"> ${k}/${d}</small>`;
  const now = Date.now();
  el.innerHTML = `<b>🌐 ONLINE</b> • ${peers.size + 1} jogando${sala}${ping}<br><span style="color:${esc(G.mpColor || '#fff')}">● ${h === myId ? '👑 ' : ''}${esc(G.mpName || 'Você')} (você)</span>${kd(me.k, me.d)}` +
    [...peers.values()].map(p => `<br><span style="color:${esc(p.color)}">● ${p.id === h ? '👑 ' : ''}${esc(p.name)}</span>${p.tgt?.dead ? ' 💀' : ''}${now - p.lastArr > 3500 ? ' <small>(ausente)</small>' : ''}${kd(p.k, p.d)}`).join('') +
    '<br><small>Enter = chat/emotes • I = voz • G = carona • abates/mortes</small>' + aviso;
}
// ---------- chat dentro do jogo (antes era um prompt() que pausava o jogo e no celular nem sempre abria) ----------
let chatEl = null, chatIn = null;
function chatUI() {
  if (chatEl) return;
  const css = document.createElement('style');
  css.textContent = `#mpChat{position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:40;display:none;flex-direction:column;gap:6px;width:min(520px,92vw);padding:10px;border-radius:14px;background:rgba(0,0,0,.72);box-shadow:0 6px 24px rgba(0,0,0,.5)}
#mpChat.show{display:flex}#mpChat input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #444;background:#111;color:#fff;font:600 16px 'Segoe UI',Arial;outline:none}
#mpChat .emos{display:flex;gap:6px;justify-content:center;flex-wrap:wrap}#mpChat .emos button{font-size:22px;line-height:1;padding:6px 8px;border-radius:10px;border:0;background:rgba(255,255,255,.12);cursor:pointer}
#mpChat .emos button:hover{background:rgba(255,255,255,.28)}#mpChat small{color:#aaa;font:12px 'Segoe UI',Arial;text-align:center}`;
  document.head.appendChild(css);
  chatEl = document.createElement('div'); chatEl.id = 'mpChat';
  chatEl.innerHTML = `<div class="emos">${EMOTES.map((e, i) => `<button type="button" data-e="${i}" title="emote ${i + 1}">${e}</button>`).join('')}</div><input maxlength="140" placeholder="Mensagem para a sala…" autocomplete="off" enterkeyhint="send"><small>Enter envia • Esc cancela • /1 a /8 = emote</small>`;
  document.body.appendChild(chatEl); chatIn = chatEl.querySelector('input');
  for (const ev of ['keydown', 'keyup', 'keypress']) chatIn.addEventListener(ev, e => {
    e.stopPropagation();
    if (ev !== 'keydown') return;
    if (e.key === 'Enter') { e.preventDefault(); enviarChat(chatIn.value); fecharChat(); }
    else if (e.key === 'Escape') { e.preventDefault(); fecharChat(); }
  });
  chatEl.querySelector('.emos').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); e.stopPropagation(); emote(+b.dataset.e); fecharChat(); });
  chatIn.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== chatIn) fecharChat(); }, 120));
}
function abrirChat() {
  if (!net.connected) { G.announce?.('🌐 OFFLINE', 'o chat volta quando reconectar', '#ff6b6b'); return; }
  chatUI(); if (chatEl.classList.contains('show')) return;
  chatIn.value = ''; chatEl.classList.add('show'); G.chatOpen = true;
  for (const k in G.keys) G.keys[k] = false; // não fica andando sozinho enquanto digita
  setTimeout(() => chatIn.focus(), 0);
}
function fecharChat() { if (!chatEl?.classList.contains('show')) return; chatEl.classList.remove('show'); G.chatOpen = false; chatIn.blur(); }
function enviarChat(t) {
  t = String(t || '').trim(); if (!t) return;
  const em = /^\/([1-8])$/.exec(t); if (em) return emote(+em[1] - 1);
  send({ t: 'chat', text: t.slice(0, 140) });
}
function emote(i) { if (i >= 0 && i < EMOTES.length && send({ t: 'emo', e: i })) mostrarEmote(G.player?.model, i, true); }
// balão do emote em cima da cabeça (meu e dos outros)
const emoSprites = new Set();
function mostrarEmote(model, i, mine) {
  if (!model?.root) return;
  if (model._emo) { model.root.remove(model._emo.s); emoSprites.delete(model._emo); }
  const s = makeLabel(EMOTES[i], '#ffffff', 'rgba(0,0,0,0)', 1.7); s.position.y = mine ? 2.6 : 3.1; model.root.add(s);
  const o = { s, model, t: 3 }; model._emo = o; emoSprites.add(o);
}
// ---------- conexão ----------
function connect() {
  if (sock && sock.readyState <= 1) return; // [online3] nunca abre duas conexões ao mesmo tempo
  clearTimeout(retryTimer);
  let s; try { s = sock = new WebSocket(WS_URL); } catch (e) { console.warn('[online]', e); return scheduleRetry(); }
  s.onopen = () => { if (s !== sock) return; retry = 0; net.connected = true; clearTimeout(dropTimer); send({ t: 'join', name: G.mpName, room: ROOM, tok: TOK }); pingT = 0; updateList(); };
  s.onclose = () => {
    if (s !== sock) return;
    const was = net.connected; net.connected = false; updateList();
    // [online3] os outros continuam na tela por até 12 s (se voltar logo, ninguém some e reaparece)
    if (was) { clearTimeout(dropTimer); dropTimer = setTimeout(() => { if (!net.connected) { clearPeers(); updateList(); } }, 12000); }
    scheduleRetry();
  };
  s.onerror = () => {};
  s.onmessage = ev => { if (s !== sock) return; let m; try { m = JSON.parse(ev.data); } catch { return; } try { onMsg(m); } catch (e) { console.warn('[online] mensagem', m?.t, e); } };
}
function onMsg(m) {
  switch (m.t) {
    case 'welcome': {
      const back = m.back && m.id === myId;
      myId = m.id; G.mpColor = m.color; if (m.name) G.mpName = m.name; me.k = m.k || 0; me.d = m.d || 0;
      if (mySeed == null) mySeed = m.seed; else if (m.seed !== mySeed && !seedBad) { seedBad = true; G.announce?.('⚠ SERVIDOR REINICIOU', 'aperte F5 para todos verem a mesma cidade', '#ffd60a'); }
      // [online3] concilia: mantém quem continua, tira quem saiu, cria quem entrou (antes apagava e recriava todos)
      const ids = new Set(m.peers.map(p => p.id));
      for (const id of [...peers.keys()]) if (!ids.has(id)) removePeer(id);
      for (const info of m.peers) { const p = peers.get(info.id); if (p) { p.k = info.k || 0; p.d = info.d || 0; if (info.st) pushState(p, info.st, Date.now()); } else makePeer(info); }
      if (!back && m.peers.length) G.announce?.('🌐 ONLINE', `${m.peers.map(p => p.name).join(', ')} já está na cidade`, m.color);
      if (back) G.feed?.('🌐 conexão de volta', 'chat');
      updateList(); break;
    }
    case 'join': if (!peers.has(m.p.id)) makePeer(m.p); G.announce?.('🌐 ' + m.p.name + ' ENTROU', 'na mesma cidade — veja no radar', m.p.color); G.feed?.(`🌐 <b>${esc(m.p.name)}</b> entrou no jogo`, 'chat'); break;
    case 'leave': { const p = peers.get(m.id); if (p) G.feed?.(`🌐 <b>${esc(p.name)}</b> saiu`, 'chat'); removePeer(m.id); break; }
    case 'snap': {
      const arr = Date.now(), o = arr - (m.ts || arr);
      // relógio: guarda o menor atraso visto (sobe devagar se o relógio do servidor andar diferente)
      net.off = net.off == null || o < net.off ? o : net.off + (o - net.off) * 0.01;
      const t = (m.ts || arr) + net.off;
      for (const [id, st] of m.s) { const p = peers.get(id); if (p) pushState(p, st, t); }
      break;
    }
    case 'shot': { const p = peers.get(m.id); if (p && m.o && m.d) { p.aimT = 1.2; fxShot(m.o, m.d, m.w); } break; }
    case 'hit': {
      const P = G.player; if (!P || P.dead || !G.started) break;
      const src = { mpName: m.name, labelText: m.name, pos: peers.get(m.from)?.pos.clone() };
      const dmg = Math.max(0, Math.min(240, Number(m.dmg) || 0));
      if (P.inCar && !P.inCar.boat) P.inCar.damage(dmg * 1.6, src); else P.damage(dmg, src);
      break;
    }
    case 'kill': {
      const kp = peers.get(m.kid), vp = peers.get(m.vid);
      if (kp) kp.k = m.kk; if (vp) vp.d = m.vd;
      if (m.kid && m.kid === myId) { me.k = m.kk; G.announce?.('🎯 ABATE!', `você derrubou ${m.victim}`, G.mpColor || '#ffd60a'); }
      if (m.vid === myId) me.d = m.vd;
      G.feed?.(m.killer ? `💀 <b>${esc(m.killer)}</b> derrubou <b>${esc(m.victim)}</b>` : `💀 <b>${esc(m.victim)}</b> caiu`, 'sab');
      updateList(); break;
    }
    case 'chat': G.feed?.(`💬 <b style="color:${esc(m.color)}">${esc(m.name)}</b>: ${esc(m.text)}`, 'chat'); break;
    case 'emo': { const p = peers.get(m.id); if (p) { mostrarEmote(p.model, m.e); G.feed?.(`<b style="color:${esc(p.color)}">${esc(p.name)}</b> ${EMOTES[m.e] || ''}`, 'chat'); } break; }
    case 'pong': net.ping = Math.max(1, Math.round(performance.now() - m.c)); updateList(); break;
    case 'err': G.announce?.('🌐 ONLINE', m.msg, '#ff6b6b'); break;
    default: G.onMpMsg?.(m); // [battle] voz (rtc)
  }
}
function scheduleRetry() { // reconecta sozinho: 1 s, 2 s, 4 s... até 15 s
  if (!wanted) return; clearTimeout(retryTimer);
  const wait = Math.min(15000, 1000 * 2 ** retry++);
  retryTimer = setTimeout(() => { if (!net.connected) connect(); }, wait);
}
// [online3] voltou para a aba / a internet voltou: reconecta na hora (antes esperava até 15 s)
const reconectarJa = () => { if (wanted && !net.connected && !(sock && sock.readyState === 0)) { retry = 0; connect(); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden) reconectarJa(); });
addEventListener('online', reconectarJa);
// fechou a aba / saiu: avisa o servidor para sumir na hora para os outros
addEventListener('pagehide', () => { if (sock?.readyState === 1) { try { send({ t: 'bye' }); sock.close(1000); } catch {} } });

export function initOnline(name) {
  if (wanted) return; wanted = true;
  G.mpName = String(name || '').replace(/[<>"'`\\]/g, '').trim().slice(0, 18) || 'Jogador ' + Math.floor(Math.random() * 90 + 10);
  try { localStorage.setItem('pm_nome', G.mpName); } catch {}
  connect();
  G.mp = {
    // só quem está na rua e com estado conhecido (quem está dentro de loja/casa não aparece nem leva tiro)
    list: () => [...peers.values()].filter(p => p.tgt && !p.tgt.in),
    shot: (o, d, w) => send({ t: 'shot', o: { x: +o.x.toFixed(2), y: +o.y.toFixed(2), z: +o.z.toFixed(2) }, d: { x: +d.x.toFixed(3), y: +d.y.toFixed(3), z: +d.z.toFixed(3) }, w }),
    hit: (p, dmg, weapon) => { if (p?.id && !p.dead && dmg > 0) send({ t: 'hit', to: p.id, dmg: Math.round(dmg), w: weapon }); },
    died: killer => send({ t: 'dead', killer }),
    chatPrompt: abrirChat, chatOpen: () => !!chatEl?.classList.contains('show'),
    emote, EMOTES,
    peers, net, me: () => myId, send, stats: me, room: ROOM, // [battle]
  };
}

const _d = new THREE.Vector3();
export function updateOnline(dt) {
  if (!wanted) return;
  if ((pingT -= dt) <= 0 && net.connected) { pingT = 3; send({ t: 'ping', c: performance.now() }); }
  if ((listT -= dt) <= 0) { listT = 1; for (const p of peers.values()) setLabel(p); updateList(); }
  for (const o of emoSprites) { o.t -= dt; o.s.position.y += dt * 0.15; if (o.t <= 0) { o.model.root.remove(o.s); emoSprites.delete(o); if (o.model._emo === o) o.model._emo = null; } }
  // ---- manda o meu estado (20x por segundo quando muda; parado: repete 1x e depois 2x por segundo) ----
  sendT -= dt;
  if (sendT <= 0 && net.connected && myId) {
    sendT = 1 / 20;
    const P = G.player, c = P.inCar || (P.ride && !P.ride.route ? P.ride : null), bus = !!(P.ride && P.ride.route);
    const st = {
      x: +P.pos.x.toFixed(2), y: +P.pos.y.toFixed(2), z: +P.pos.z.toFixed(2), yaw: +P.yaw.toFixed(2),
      v: c ? (c.heli ? 'heli' : c.boat ? 'boat' : c.type) || null : null,
      vy: c ? +c.yaw.toFixed(3) : 0, vp: c ? +(c.pitch || c.tilt || 0).toFixed(3) : 0, vr: c ? +(c.roll || 0).toFixed(3) : 0,
      vc: c?.model?.userData?.paintHex ?? c?.model?.userData?.paint?.color?.getHex?.(), sp: c ? +(c.speed || 0).toFixed(1) : 0,
      w: P.weapon, aim: !!(G.mouse.right || G.mouse.down), dead: !!P.dead, sw: !!P.swim, in: !!G.interior, hp: Math.round(P.hp),
      jet: !!c?.jet, bus,
    };
    if (c) { st.x = +c.pos.x.toFixed(2); st.z = +c.pos.z.toFixed(2); st.y = +((c.pos.y || 0)).toFixed(2); } // posição do veículo (antes ia a do corpo, que no carro fica deslocada)
    try { Object.assign(st, G.mpExtra?.() || {}); } catch {} // [battle] carona, horário, voo
    const key = JSON.stringify(st), now = performance.now();
    if (key !== lastSent) { send({ t: 'st', s: st }); lastSent = key; lastSendAt = now; repeatSend = 1; }
    else if (repeatSend > 0 || now - lastSendAt > 500) { send({ t: 'st', s: st }); repeatSend = 0; lastSendAt = now; } // [online3] confirma a parada (sem "passar do ponto" nos outros) + sinal de vida
  }
  // ---- desenha os outros ----
  const rnow = Date.now();
  for (const p of peers.values()) {
    const st = p.tgt; if (!st) { p.model.root.visible = false; continue; }
    if (G.mpPeerHook?.(p, dt)) { escalaRotulo(p); continue; } // [battle] de carona: posicionado pelo online2.js
    const k = Math.min(1, dt * 14);
    const before = _d.copy(p.pos);
    if (!sample(p, rnow - (p.delay || 120))) _f.set(st.x, st.y, st.z);
    if (p.pos.distanceTo(_f) > 30) p.pos.copy(_f); else p.pos.lerp(_f, Math.min(1, dt * 30));
    const moved = Math.hypot(p.pos.x - before.x, p.pos.z - before.z) / Math.max(dt, 1e-3);
    p.spd += (Math.min(moved, 60) - p.spd) * Math.min(1, dt * 8);
    p.yaw += angleDiff(p.yaw, _ang.yaw) * k; p.dead = st.dead;
    setVehicle(p, st.v, st);
    const m = p.model;
    // dentro de loja/casa ou de ônibus: não aparece na rua
    m.root.visible = !st.in && !st.bus && (!p.veh || !!p.veh.T?.bike);
    if (p.label) { p.label.visible = !st.in; escalaRotulo(p); }
    if (p.veh) {
      const vm = p.veh.model; vm.visible = !st.in;
      vm.position.copy(p.pos); vm.rotation.order = 'YXZ';
      p.vyaw = p.vyaw == null ? _ang.vy : p.vyaw + angleDiff(p.vyaw, _ang.vy) * Math.min(1, dt * 20);
      if (p.veh.heli) { vm.rotation.set(0, p.vyaw, 0); vm.userData.body?.rotation.set(_ang.vp, 0, _ang.vr); if (vm.userData.rotor) vm.userData.rotor.rotation.y += dt * 30; if (vm.userData.trot) vm.userData.trot.rotation.x += dt * 45; if (vm.userData.disc) vm.userData.disc.material.opacity = 0.18; }
      else {
        vm.rotation.set(-(_ang.vp || 0), p.vyaw, _ang.vr || 0);
        if (!p.veh.T?.bike && G.mpSeatDriver) { G.mpSeatDriver(p); m.root.visible = !st.in; } // [battle] amigo sentado ao volante (antes sumia)
        if (vm.userData.body && p.veh.T?.bike) vm.userData.body.rotation.z = -Math.max(-1, Math.min(1, (st.sp || 0) / 54)) * angleDiff(p.vyaw, _ang.vy) * 3;
        for (const w of (vm.userData.wheels || [])) w.rotation.x += (st.sp || 0) * dt / 0.42;
      }
      if (p.veh.T?.bike) { // piloto sentado na moto
        _f.set(Math.sin(p.vyaw), 0, Math.cos(p.vyaw));
        m.root.position.copy(p.pos).addScaledVector(_f, -0.18); m.root.position.y = p.pos.y - 0.28;
        m.root.rotation.order = 'YXZ'; m.root.rotation.set(0.12, p.vyaw, vm.userData.body?.rotation.z || 0);
        animateHuman(m, 0, 0, true); if (m.gltf) aimGltfHuman(m, _f.clone().setY(-0.25).normalize(), 'pistola');
        if (m.parts?.gun) m.parts.gun.visible = false;
      }
      if (p.label) p.label.position.y = 2.35;
      continue;
    }
    // a pé
    if (m._base != null && m.root.scale.x !== m._base) m.root.scale.setScalar(m._base); // [battle] saiu do carro: tamanho normal
    m.root.position.copy(p.pos); m.root.rotation.order = 'XYZ'; m.root.rotation.set(0, p.yaw, 0);
    if (m.heldWeapon !== st.w) setHeldWeapon(m, st.w);
    const voando = st.fl && !st.dead;
    const move = st.dead || voando ? 0 : Math.min(1, p.spd / 5);
    p.phase += dt * p.spd * 1.7;
    p.aimT = Math.max(0, (p.aimT || 0) - dt);
    const aiming = (st.aim || p.aimT > 0) && !st.dead;
    animateHuman(m, p.phase, move, aiming);
    if (m.gltf && aiming && st.w !== 'soco' && st.w !== 'machado') aimGltfHuman(m, _f.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)), st.w);
    // [online3] voando (herói/dragão): corpo deitado para a frente quando vai rápido, em pé quando paira (antes "andava no ar")
    const incl = st.dead ? -Math.PI / 2 : st.sw ? 1.25 : voando ? (p.spd > 4 ? 1.15 : 0.12) : 0;
    if (m.body) {
      m.body.rotation.x += (incl - m.body.rotation.x) * Math.min(1, dt * 6);
      m.body.position.y += ((st.sw ? 1.05 : 0) - m.body.position.y) * Math.min(1, dt * 6);
    }
  }
}
