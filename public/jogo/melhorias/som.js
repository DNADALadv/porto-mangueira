// =====================================================================================
// SUGESTÃO 6 — SOM REALISTA (acústica da cidade, balas passando, impactos, corpo)
//
// Tudo sintetizado na hora (Web Audio), sem baixar arquivo nenhum. Segue os volumes do menu.
//  • ECO DA CIDADE: cada tiro/explosão "procura" as paredes em volta (8 direções) e devolve
//    ecos com o atraso certo da distância (som a 343 m/s). Entre prédios: estalos secos
//    rebatendo; em lugar aberto: um rolar grave e longo — como em CS2 e GTA V;
//  • BALA PASSANDO PERTO: zunido/estalo supersônico que vem do lado certo (bala de NPC que
//    passa a menos de 3 m da sua cabeça);
//  • IMPACTO POR SUPERFÍCIE: metal (ping), concreto (estalo), asfalto/terra (baque surdo),
//    carne (tapa abafado) e tiro na cabeça (estalo seco característico);
//  • CÁPSULAS caindo no chão depois de cada tiro seu;
//  • CORPO batendo no chão/parede, atropelamento, lataria amassando e vidro;
//  • ZUMBIDO no ouvido quando uma explosão estoura perto de você;
//  • CORAÇÃO acelerado com pouca vida.
// =====================================================================================
import { G, THREE, sfx } from '../engine.js';
import { rayBlock } from '../world.js';
import { bus, onFrame, rnd } from './fx.js';

let ac, master, noiseBuf;
function A() {
  if (!ac) {
    ac = new AudioContext(); master = ac.createGain(); master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    document.addEventListener('visibilitychange', () => (document.hidden ? ac.suspend() : ac.resume()));
  }
  if (ac.state === 'suspended' && !document.hidden) ac.resume();
  return ac;
}
const vol = () => { const s = G.settings || {}; return G.muted ? 0 : (s.volumeGeral ?? 0.8) * (s.volumeEfeitos ?? 1) * 0.65; };

// ---------------------------------------------------------------- blocos de som
function panFor(pos) {
  if (!pos || !G.camera) return 0;
  const c = G.camera.position, dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz) + 1;
  const f = new THREE.Vector3(); G.camera.getWorldDirection(f);
  return Math.max(-1, Math.min(1, (dx * -f.z + dz * f.x) / d)) * 0.85;
}
function distGain(pos, maxD) { if (!pos) return 1; const c = G.camera.position, d = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z); return Math.pow(Math.max(0, 1 - d / maxD), 1.5); }
function out(pan, t0) { const p = A().createStereoPanner(); p.pan.value = pan; p.connect(master); return p; }
// ruído filtrado com envelope (t0 = atraso em segundos)
function burst({ t = 0, dur = 0.1, f = 1000, q = 0.8, type = 'lowpass', g = 0.3, pan = 0, f2 = null, attack = 0.002 }) {
  if (g < 0.003) return;
  const c = A(), t0 = c.currentTime + t, s = c.createBufferSource(); s.buffer = noiseBuf;
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  const e = c.createGain(); e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(g, t0 + attack); e.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl); fl.connect(e); e.connect(out(pan)); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
}
function tone({ t = 0, f = 440, f2 = null, dur = 0.2, g = 0.2, type = 'sine', pan = 0 }) {
  if (g < 0.003) return;
  const c = A(), t0 = c.currentTime + t, o = c.createOscillator(), e = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  e.gain.setValueAtTime(0.0001, t0); e.gain.exponentialRampToValueAtTime(g, t0 + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(e); e.connect(out(pan)); o.start(t0); o.stop(t0 + dur + 0.05);
}

// ---------------------------------------------------------------- eco da cidade
const LOUD = { pistola: 0.6, smg: 0.55, metralhadora: 0.8, minigun: 0.6, escopeta: 1, sniper: 1.2, lanca: 0.9, canhao: 1.4, boom: 1.6 };
const DIRS = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)));
let lastEcho = 0;
function cityEcho(pos, loud) {
  const now = performance.now(); if (now - lastEcho < 90) return; lastEcho = now; // minigun não vira barulho branco
  const src = pos ? new THREE.Vector3(pos.x, 1.5, pos.z) : G.player.pos.clone().setY(G.player.pos.y + 1.5);
  const toListener = Math.hypot(src.x - G.camera.position.x, src.z - G.camera.position.z);
  const att = Math.pow(Math.max(0, 1 - toListener / 260), 1.3) * loud;
  if (att < 0.02) return;
  const walls = [];
  let open = 0;
  for (const d of DIRS) { const t = rayBlock(src, d, 90); if (t < 90) walls.push({ t, d }); else open++; }
  walls.sort((a, b) => a.t - b.t);
  for (const w of walls.slice(0, 4)) {
    const delay = (2 * w.t) / 343, g = 0.22 * att * (1 - w.t / 100);
    const refl = src.clone().addScaledVector(w.d, w.t);
    burst({ t: delay, dur: 0.18 + w.t / 400, f: 2200 - w.t * 12, q: 0.6, g, pan: panFor(refl) });
    burst({ t: delay + 0.01, dur: 0.25, f: 260, q: 0.7, g: g * 0.7, pan: panFor(refl) });
  }
  // lugar aberto / ruas largas: o tiro "rola" pela cidade
  const roll = 0.1 + open / 8;
  burst({ t: 0.06, dur: 0.9 + roll * 1.2, f: 520, f2: 180, q: 0.5, g: 0.16 * att * roll, attack: 0.05 });
}

let lastShell = 0;
const _shot = sfx.shot;
sfx.shot = function (kind, pos) {
  const r = _shot.apply(this, arguments);
  try {
    if (kind === 'soco' || kind === 'machado') return r;
    cityEcho(pos, LOUD[kind] ?? 0.6);
    // cápsulas caindo (só os tiros do jogador, a pé)
    if (!pos && !G.player.inCar && kind !== 'lanca' && performance.now() - lastShell > 120) { // no máx. ~8 por segundo (minigun)
      lastShell = performance.now();
      const shell = kind === 'escopeta';
      for (let i = 0; i < 2; i++) tone({ t: rnd(0.35, 0.55) + i * rnd(0.08, 0.14), f: shell ? rnd(900, 1200) : rnd(3200, 4600), dur: shell ? 0.08 : 0.06, g: 0.03 * (i ? 0.5 : 1), type: shell ? 'triangle' : 'sine' });
    }
  } catch {}
  return r;
};
bus.on('blast', b => {
  cityEcho(b.pos, LOUD.boom);
  // zumbido no ouvido se estourou perto
  const P = G.player, d = Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z);
  if (d < 16 && !P.dead) { const k = 1 - d / 16; tone({ f: 3900, dur: 1.5 + k * 2.5, g: 0.05 * k + 0.01 }); tone({ f: 4300, dur: 1 + k * 2, g: 0.02 * k }); }
});

// ---------------------------------------------------------------- balas
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3();
bus.on('bulletImpact', e => {
  // 1) zunido de bala inimiga passando perto
  if (!e.isPlayer && G.player && !G.player.dead) {
    const P = G.player, head = _h.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
    _a.copy(e.end).sub(e.origin); const L = _a.length(); _a.divideScalar(L || 1);
    const t = Math.max(0, Math.min(L, _b.copy(head).sub(e.origin).dot(_a)));
    const closest = e.origin.clone().addScaledVector(_a, t), d = closest.distanceTo(head);
    if (d < 3 && t < L - 0.5 && e.hit !== P) {
      const k = 1 - d / 3, pan = panFor(closest);
      burst({ dur: 0.16, f: 4200, f2: 900, q: 2.2, type: 'bandpass', g: 0.22 * k + 0.02, pan });
      if (e.weaponId === 'metralhadora' || e.weaponId === 'sniper') burst({ dur: 0.03, f: 3000, type: 'highpass', g: 0.25 * k, pan }); // estalo supersônico
    }
  }
  // 2) carne
  if (e.hit?.K) {
    const g = 0.35 * distGain(e.end, 70), pan = panFor(e.end);
    burst({ dur: 0.07, f: 900, q: 0.9, g, pan }); tone({ f: 150, f2: 70, dur: 0.09, g: g * 0.6, pan });
    if (e.head) { burst({ dur: 0.04, f: 3500, type: 'highpass', g: g * 1.1, pan }); tone({ f: 1900, dur: 0.05, g: 0.06, type: 'triangle', pan }); }
  }
});
let lastSurf = 0;
bus.on('surfaceHit', s => {
  const now = performance.now(); if (now - lastSurf < 30) return; lastSurf = now; // rajada de minigun: um som de impacto a cada 30 ms basta
  const g = distGain(s.pos, 60), pan = panFor(s.pos);
  if (s.kind === 'metal') { tone({ f: rnd(2200, 3600), f2: rnd(1800, 2400), dur: 0.25, g: 0.07 * g, type: 'triangle', pan }); burst({ dur: 0.05, f: 4000, type: 'highpass', g: 0.15 * g, pan }); }
  else if (s.kind === 'concreto') { burst({ dur: 0.06, f: 2600, type: 'highpass', q: 0.7, g: 0.16 * g, pan }); if (Math.random() < 0.25) burst({ t: 0.02, dur: 0.22, f: 5000, f2: 1500, q: 4, type: 'bandpass', g: 0.05 * g, pan }); }
  else burst({ dur: 0.08, f: 600, q: 0.7, g: 0.2 * g, pan });
});

// ---------------------------------------------------------------- corpos e carros
bus.on('ragImpact', e => {
  const g = Math.min(1, e.speed / 14) * distGain(e.pos, 60), pan = panFor(e.pos);
  burst({ dur: 0.16, f: 380, q: 0.7, g: 0.5 * g, pan }); tone({ f: 90, f2: 45, dur: 0.18, g: 0.35 * g, pan });
});
bus.on('runOver', e => {
  const g = Math.min(1, e.speed / 20) * distGain(e.actor.pos, 70), pan = panFor(e.actor.pos);
  burst({ dur: 0.2, f: 700, q: 0.6, g: 0.6 * g, pan }); tone({ f: 120, f2: 50, dur: 0.22, g: 0.5 * g, pan });
  burst({ t: 0.02, dur: 0.05, f: 2500, type: 'highpass', g: 0.2 * g, pan }); // estalo
});
bus.on('carImpact', e => {
  const k = Math.min(1, e.strength / 20), g = k * distGain(e.pos, 90), pan = panFor(e.pos);
  burst({ dur: 0.35, f: 1100, f2: 300, q: 1.2, type: 'bandpass', g: 0.6 * g, pan });
  tone({ f: 70, f2: 40, dur: 0.3, g: 0.4 * g, pan });
  for (let i = 0; i < 3 + k * 5; i++) tone({ t: 0.03 + i * rnd(0.02, 0.06), f: rnd(3000, 6500), dur: 0.08, g: 0.03 * g, type: 'triangle', pan }); // vidro/peças
});

// ---------------------------------------------------------------- coração com pouca vida
let beat = 0;
onFrame((dt, raw) => {
  if (!ac && !G.started) return;
  A(); master.gain.value = vol();
  const P = G.player; if (!P || P.dead || G.deadEye?.active) return;
  if (P.hp < 30 && (beat -= raw) <= 0) {
    beat = 0.55 + P.hp / 60;
    const g = 0.35 * (1 - P.hp / 30) + 0.1;
    tone({ f: 62, f2: 40, dur: 0.16, g }); tone({ t: 0.19, f: 55, f2: 38, dur: 0.16, g: g * 0.65 });
  }
});

export const Som = { burst, tone };
