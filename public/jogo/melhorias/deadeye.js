// =====================================================================================
// SUGESTÃO 5 — "OLHO DE FALCÃO" (mecânica de mira em câmera lenta, no estilo Dead Eye do RDR)
//
//  • barra dourada abaixo do minimapa: enche matando (+12), acertando a cabeça (+6)
//    e acertando (+2); devagar sozinha até 25%;
//  • SEGURE V: o tempo desacelera (25%), a tela fica sépia com vinheta, ouve-se o coração;
//  • com V seguro, CLIQUE nos inimigos para MARCAR (até as balas do pente, máx. 6) — um X
//    vermelho fica na cabeça de cada um;
//  • SOLTE V: o personagem dispara sozinho em sequência em cada marca;
//  • a barra esvazia enquanto V estiver seguro (≈ 5 s de tempo real com ela cheia).
// Não funciona dentro de carro, com soco/machado ou lança-foguetes.
// =====================================================================================
import { G, THREE, applyLook } from '../engine.js';
import { shoot, WEAPONS } from '../weapons.js';
import { rayBlock } from '../world.js';
import { bus, onFrame } from './fx.js';

const D = { meter: 25, active: false, marks: [], firing: false };
G.deadEye = D;

// ---------------------------------------------------------------- interface
let bar, fill, layer;
function ui() {
  if (bar) return;
  bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:24px;bottom:22px;width:292px;height:6px;background:rgba(0,0,0,.45);border-radius:3px;z-index:15;pointer-events:none;box-shadow:0 0 0 1px rgba(255,255,255,.12)';
  fill = document.createElement('div');
  fill.style.cssText = 'height:100%;width:0;background:linear-gradient(90deg,#c08a1e,#ffd479);border-radius:3px;transition:width .2s';
  bar.appendChild(fill);
  const lbl = document.createElement('div');
  lbl.textContent = 'V • OLHO DE FALCÃO';
  lbl.style.cssText = 'position:absolute;right:0;top:-14px;font:700 9px Segoe UI,Arial;letter-spacing:1px;color:#ffd479;text-shadow:0 0 3px #000';
  bar.appendChild(lbl);
  document.body.appendChild(bar);
  layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:16';
  document.body.appendChild(layer);
}

// ---------------------------------------------------------------- som (coração e zumbido grave)
let ac, beatT = 0;
function audio() { if (!ac) ac = new AudioContext(); if (ac.state === 'suspended') ac.resume(); return ac; }
function vol() { const s = G.settings || {}; return G.muted ? 0 : (s.volumeGeral ?? 0.8) * (s.volumeEfeitos ?? 1); }
function thump(t0, v) {
  const c = audio(), o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(70, t0); o.frequency.exponentialRampToValueAtTime(38, t0 + 0.14);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + 0.22);
}
function whoosh(down) {
  const c = audio(), n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * 0.6, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; const g = c.createGain(), t = c.currentTime;
  f.frequency.setValueAtTime(down ? 3000 : 300, t); f.frequency.exponentialRampToValueAtTime(down ? 200 : 2500, t + 0.5);
  g.gain.setValueAtTime(0.25 * vol(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
  n.buffer = b; n.connect(f); f.connect(g); g.connect(c.destination); n.start();
}

// ---------------------------------------------------------------- liga / desliga
function canUse() {
  const P = G.player, W = WEAPONS[P?.weapon];
  return P && !P.dead && !P.inCar && !G.interior && W && !W.melee && !W.rocket && D.meter > 8 && !D.firing;
}
function begin() {
  if (D.active || !canUse()) return;
  D.active = true; D.marks = []; G.slowmo = 0.25; whoosh(true);
  if (!G._visualFx && G.renderer) G.renderer.domElement.style.filter += ' sepia(.55) contrast(1.1)';
}
function end() {
  if (!D.active) return;
  D.active = false; whoosh(false);
  if (!G._visualFx) applyLook();
  if (D.marks.length) fireMarks(); else G.slowmo = 1;
}

// dispara em cada marca, uma depois da outra
function fireMarks() {
  D.firing = true;
  const P = G.player, id = P.weapon, W = WEAPONS[id];
  let i = 0;
  const next = () => {
    const mk = D.marks[i++];
    if (!mk || P.dead || (P.mag[id] ?? 0) <= 0) { D.firing = false; D.marks = []; G.slowmo = 1; layer.innerHTML = ''; return; }
    mk.el?.remove();
    const a = mk.a;
    if (!a.dead) {
      const head = headPos(a), origin = P.pos.clone().setY(P.pos.y + 1.5);
      const dir = head.clone().sub(origin).normalize();
      P.yaw = Math.atan2(dir.x, dir.z); P.aimT = 1;
      const hp0 = a.hp; W._tiro = 0; shoot(P, origin, dir, id); // Dead Eye não erra (espalhamento zero só neste tiro)
      // é sempre tiro na cabeça: sem o patch do weapons.js (que já multiplica), aplica o bônus aqui
      if (!a.dead && a.hp < hp0 && !(a._hitDir && a._hitDir.t === G.t && a._hitDir.head)) a.damage((W.dmg || 30) * ((W.head ?? 2.5) - 1), P);
      G.muzzleFlash?.(origin.clone().addScaledVector(dir, 0.8), id);
      P.mag[id]--; G.recoil = (G.recoil || 0) + 0.01;
    }
    setTimeout(next, 140);
  };
  G.slowmo = 0.5; next();
}

function headPos(a) {
  const sc = (a.K.scale || 1) * (a.model.root?.scale?.y || 1);
  return new THREE.Vector3(a.pos.x, (a.pos.y || 0) + a.model.height * sc * (a.model.biped ? 0.9 : 0.6), a.pos.z);
}

// marca o inimigo mais perto da mira (até ~6% da tela de distância)
const _p = new THREE.Vector3();
function markAtCrosshair() {
  const P = G.player, cap = Math.min(6, P.mag[P.weapon] ?? 0);
  if (D.marks.length >= cap) return;
  let best = null, bd = 0.07;
  for (const a of G.actors) {
    if (a.dead || (!a.hostile && a.kind !== 'civil')) continue;
    const h = headPos(a); _p.copy(h).project(G.camera);
    if (_p.z > 1) continue;
    const d = Math.hypot(_p.x, _p.y * (innerHeight / innerWidth));
    if (d < bd) {
      const cam = G.camera.position, dir = h.clone().sub(cam), L = dir.length();
      if (rayBlock(cam, dir.normalize(), L) < L - 0.5) continue; // atrás de parede
      bd = d; best = a;
    }
  }
  if (!best) return;
  const el = document.createElement('div');
  el.textContent = '✕';
  el.style.cssText = 'position:fixed;transform:translate(-50%,-50%);font:900 22px Arial;color:#e01b1b;text-shadow:0 0 4px #000;pointer-events:none';
  layer.appendChild(el);
  D.marks.push({ a: best, el });
  try { const c = audio(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime; o.type = 'triangle'; o.frequency.value = 1400; g.gain.setValueAtTime(0.08 * vol(), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(g); g.connect(c.destination); o.start(); o.stop(t + 0.13); } catch {}
}

// ---------------------------------------------------------------- entrada
addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat && G.started && !G.paused && document.activeElement?.tagName !== 'INPUT') begin(); });
addEventListener('keyup', e => { if (e.code === 'KeyV') end(); });
// clique durante o Olho de Falcão marca alvos (e não atira)
addEventListener('mousedown', e => { if (!D.active || e.button !== 0) return; e.stopPropagation(); G.mouse.down = false; markAtCrosshair(); }, true);
addEventListener('blur', () => end());

// ---------------------------------------------------------------- enche a barra
bus.on('headshot', () => (D.meter = Math.min(100, D.meter + 6)));
const seen = new WeakSet();
onFrame((dt, raw) => {
  ui();
  // acerto comum também enche um pouco (o main.js define G.onHitMarker depois de carregar os módulos)
  if (G.onHitMarker && !G.onHitMarker._de) { const o = G.onHitMarker; const w = (...a) => { D.meter = Math.min(100, D.meter + 2); return o(...a); }; w._de = true; G.onHitMarker = w; }
  if (!D.active && D.meter < 25) D.meter = Math.min(25, D.meter + raw * 1.5);
  for (const a of G.actors) if (a.dead && !seen.has(a)) { seen.add(a); if (a.K.hostile && Math.hypot(a.pos.x - G.player.pos.x, a.pos.z - G.player.pos.z) < 80) D.meter = Math.min(100, D.meter + 12); }
  if (D.active) {
    D.meter -= raw * 18; G.slowmo = 0.25; G.mouse.down = false;
    if (D.meter <= 0 || !canUseWhileActive()) { D.meter = Math.max(0, D.meter); end(); }
    if ((beatT -= raw) <= 0) { beatT = 0.85; const c = audio(), t = c.currentTime, v = 0.5 * vol(); thump(t, v); thump(t + 0.2, v * 0.6); }
  }
  fill.style.width = D.meter + '%';
  bar.style.display = G.player?.inCar ? 'none' : '';
  // X vermelho acompanha a cabeça do alvo
  for (const mk of D.marks) {
    if (!mk.el) continue;
    _p.copy(headPos(mk.a)).project(G.camera);
    mk.el.style.left = ((_p.x + 1) / 2 * innerWidth) + 'px'; mk.el.style.top = ((1 - _p.y) / 2 * innerHeight) + 'px';
    mk.el.style.display = _p.z > 1 ? 'none' : '';
  }
});
function canUseWhileActive() { const P = G.player, W = WEAPONS[P?.weapon]; return P && !P.dead && !P.inCar && W && !W.melee && !W.rocket; }
export const DeadEye = D;
