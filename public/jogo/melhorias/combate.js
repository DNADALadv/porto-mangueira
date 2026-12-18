// COMBATE CORPO A CORPO (inspirado em Marvel's Spider-Man)
// Com SOCO ou MACHADO na mão (tecla 1 / 2):
//   clique esquerdo  = combo de 4 golpes (direto, cruzado, gancho e chute); o herói "voa" até o inimigo mais próximo
//   Z                = esquiva; no instante do aviso de perigo vira ESQUIVA PERFEITA (câmera lenta + contra-ataque)
//   botão direito    = GOLPE FINAL (gasta 50 de foco)
//   R                = cura (gasta 50 de foco)
// Acertar enche a barra de FOCO. Todo golpe tem uma pausinha no impacto (hit stop), tremor e som.
import { G, THREE, sfx } from '../engine.js';
import { WEAPONS } from '../weapons.js';
import { Player } from '../player.js';
import { collideCircle } from '../world.js';
import { FX, onFrame, rnd } from './fx.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
const _qp = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _d = new V3();
const GOLPES = [
  { nome: 'direto', pose: 'jabR', dur: 0.26, impacto: 0.09, dmg: 14, empurra: 1.2 },
  { nome: 'cruzado', pose: 'jabL', dur: 0.26, impacto: 0.09, dmg: 16, empurra: 1.2 },
  { nome: 'gancho', pose: 'gancho', dur: 0.32, impacto: 0.12, dmg: 20, empurra: 1.8 },
  { nome: 'chute', pose: 'chute', dur: 0.42, impacto: 0.17, dmg: 30, empurra: 4, fimCombo: true },
];
const FINAL = { nome: 'golpe final', pose: 'giro', dur: 0.75, impacto: 0.36, dmg: 999, empurra: 0, final: true };
const st = { passo: 0, ultimo: -9, ataque: null, combo: 0, comboT: 0, esquiva: null, esqCd: 0, inv: 0, foco: 0, perigo: null, contra: 0, dirAnt: false, focoT: 0 };
const corpoACorpo = () => WEAPONS[G.player?.weapon]?.melee;
const ehMachado = () => G.player?.weapon === 'machado';

// ---------- som ----------
let ac = null, ruido = null;
function A() {
  if (ac) return ac;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  ruido = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = ruido.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}
// volume dos efeitos conforme as configurações (geral × efeitos), relativo ao padrão 0.8
const volFx = () => Math.max(0.0001, ((G.settings?.volumeGeral ?? 0.8) / 0.8) * (G.settings?.volumeEfeitos ?? 1));
function chiado(f0, f1, dur, g, tipo = 'bandpass', q = 1) {
  if (G.muted) return; const c = A(); if (c.state === 'suspended') c.resume(); g = Math.max(0.0002, g * volFx());
  const t = c.currentTime, s = c.createBufferSource(), fl = c.createBiquadFilter(), e = c.createGain();
  s.buffer = ruido; fl.type = tipo; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(e); e.connect(c.destination); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tom(f0, f1, dur, g, tipo = 'sine') {
  if (G.muted) return; g = Math.max(0.0002, g * volFx()); const c = A(); const t = c.currentTime, o = c.createOscillator(), e = c.createGain();
  o.type = tipo; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(e); e.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
}
const somVento = forte => chiado(forte ? 900 : 1500, forte ? 300 : 600, forte ? 0.22 : 0.13, forte ? 0.22 : 0.12, 'bandpass', 0.8);
const somSoco = forte => { tom(forte ? 120 : 160, 45, forte ? 0.28 : 0.16, forte ? 0.7 : 0.45); chiado(2200, 500, 0.09, forte ? 0.5 : 0.3, 'lowpass', 0.7); };
const somPerigo = () => { tom(1400, 1900, 0.12, 0.08, 'triangle'); };
const somPerfeito = () => { chiado(4000, 300, 0.5, 0.25, 'bandpass', 2); tom(300, 90, 0.5, 0.25); };

// ---------- HUD: foco, combo, aviso de perigo, textos ----------
let hud = null;
function H() {
  if (hud) return hud;
  const css = document.createElement('style');
  css.textContent = `
  #bbFoco{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:12;pointer-events:none;width:240px;opacity:0;transition:opacity .3s;font:600 10px 'Segoe UI',Arial;letter-spacing:.35em;color:#bbb;text-align:center}
  #bbFoco .b{height:4px;background:rgba(255,255,255,.15);margin-top:5px;overflow:hidden}
  #bbFoco i{display:block;height:100%;width:0;background:#fff;transition:width .15s}
  #bbFoco.cheio i{background:#ffd60a;box-shadow:0 0 10px #ffd60a}
  #bbCombo{position:fixed;right:44px;top:42%;z-index:12;pointer-events:none;font:800 46px/1 'Segoe UI',Arial;color:#fff;text-shadow:0 3px 10px #000;opacity:0;transition:opacity .25s;text-align:right}
  #bbCombo small{display:block;font:600 12px 'Segoe UI',Arial;letter-spacing:.4em;color:#ccc;margin-top:4px}
  #bbPerigo{position:fixed;z-index:12;pointer-events:none;transform:translate(-50%,-100%);font:900 26px/1 Arial;color:#ff9f0a;text-shadow:0 0 10px #ff3b30,0 0 2px #000;opacity:0;letter-spacing:-2px}
  #bbPerigo.agora{color:#ff3b30;animation:bbPisca .12s infinite alternate}
  @keyframes bbPisca{from{transform:translate(-50%,-100%) scale(1)}to{transform:translate(-50%,-100%) scale(1.3)}}
  #bbTexto{position:fixed;left:50%;top:30%;transform:translateX(-50%);z-index:12;pointer-events:none;font:800 24px 'Segoe UI',Arial;letter-spacing:.3em;color:#fff;text-shadow:0 2px 10px #000;opacity:0;transition:opacity .3s}`;
  document.head.appendChild(css);
  const mk = (id, html) => { const e = document.createElement('div'); e.id = id; e.innerHTML = html; document.body.appendChild(e); return e; };
  hud = { foco: mk('bbFoco', 'FOCO<div class="b"><i></i></div>'), combo: mk('bbCombo', ''), perigo: mk('bbPerigo', '〰〰'), texto: mk('bbTexto', '') };
  hud.focoBar = hud.foco.querySelector('i');
  return hud;
}
let textoT = 0;
function texto(t, cor = '#fff') { const h = H(); h.texto.textContent = t; h.texto.style.color = cor; h.texto.style.opacity = 1; textoT = 1.1; }

// ---------- tempo: pausa de impacto e câmera lenta ----------
let lentoAte = 0, lentoVal = 1;
function lento(val, segReais) {
  if ((G.slowmo ?? 1) < 1 && G.slowmo !== lentoVal) return; // outra câmera lenta (Olho de Falcão, morte) manda
  G.slowmo = lentoVal = val; lentoAte = performance.now() + segReais * 1000;
}
const hitStop = seg => lento(0.06, seg);

// ---------- alvo (ímã) ----------
function acharAlvo(P, raio) {
  const cf = _d.set(Math.sin(G.camYaw + Math.PI), 0, Math.cos(G.camYaw + Math.PI));
  let best = null, bestS = Infinity;
  for (const a of G.actors) {
    if (a.dead || a.ragdoll) continue;
    const dx = a.pos.x - P.pos.x, dz = a.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    if (d > raio || Math.abs(a.pos.y - P.pos.y) > 2.5) continue;
    const dot = d > 0.01 ? (dx * cf.x + dz * cf.z) / d : 1;
    const hostil = a.hostile;
    if (!hostil && (d > 3 || dot < 0.5)) continue;   // civil só se estiver bem na frente e perto
    if (d > 2.5 && dot < 0.35) continue;              // longe: só o que está na direção da câmera
    const s = d * (hostil ? 1 : 2.5) * (1.6 - dot);
    if (s < bestS) { bestS = s; best = a; }
  }
  return best;
}

// ---------- ataque (chamado pelo player.js no clique) ----------
function ataque(P) {
  if (st.esquiva || (st.ataque && st.ataque.g.final)) return 0.08;
  const i = G.t - st.ultimo < 0.9 ? (st.passo + 1) % GOLPES.length : 0;
  st.passo = i; st.ultimo = G.t;
  const g = GOLPES[i];
  st.ataque = { g, t: 0, alvo: acharAlvo(P, 9), hit: false };
  somVento(g.fimCombo);
  return g.dur * 0.82;
}
function golpeFinal(P) {
  if (st.foco < 50) { texto('FOCO INSUFICIENTE', '#888'); return; }
  const alvo = acharAlvo(P, 10);
  if (!alvo) { texto('SEM ALVO', '#888'); return; }
  st.foco -= 50; st.ataque = { g: FINAL, t: 0, alvo, hit: false };
  lento(0.3, 0.9); somVento(true); texto('GOLPE FINAL', '#ffd60a');
}

// ---------- impacto ----------
function impacto(P, A) {
  const g = A.g; let a = A.alvo;
  const perto = x => x && !x.dead && Math.hypot(x.pos.x - P.pos.x, x.pos.z - P.pos.z) < 2.7;
  if (!perto(a)) { a = null; const f = _d.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)); for (const x of G.actors) { if (!perto(x)) continue; const dx = x.pos.x - P.pos.x, dz = x.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1; if ((dx * f.x + dz * f.z) / d > 0.3) { a = x; break; } } }
  if (!a) return; // errou: só o vento do golpe
  const dir = new V3(a.pos.x - P.pos.x, 0, a.pos.z - P.pos.z).normalize();
  const contra = G.t < st.contra; if (contra) st.contra = 0;
  let dmg = g.final ? (a.K.boss ? (a.K.hp || 600) * 0.3 : a.hp + 1) : g.dmg * (ehMachado() ? 2.6 : 1) * (contra ? 2 : 1);
  const vaiMorrer = dmg >= a.hp;
  a._hitDir = { d: new V3(dir.x, 0.25, dir.z), p: a.pos.clone().setY(1.3), t: G.t, head: false };
  if (vaiMorrer && (g.final || g.fimCombo)) G._blast = { pos: a.pos.clone().addScaledVector(dir, -1.3), t: G.t }; // o corpo voa longe (ragdoll)
  a.damage(dmg, P);
  if (!a.dead) {
    a._kb = { x: dir.x * g.empurra * 7, z: dir.z * g.empurra * 7, t: 0.18 }; // tranco para trás
    atordoar(a, g.fimCombo ? 0.9 : g.final ? 1.5 : 0.35);
  }
  // efeitos
  const pt = a.pos.clone().setY(1.25).addScaledVector(dir, -0.3);
  FX.sparks(pt, dir.clone().multiplyScalar(-1), g.final ? 18 : 7, 0xfff0c8, g.final ? 9 : 5);
  FX.smoke({ pos: pt, vel: new V3(dir.x * 2, 0.5, dir.z * 2), size: 0.25, endSize: g.final ? 1.6 : 0.8, life: 0.35, alpha: 0.5, color: 0xffffff, keep: true });
  if (g.final) FX.glow({ pos: pt, size: 2.5, endSize: 4, life: 0.18, color: 0xffd060, keep: true });
  if (ehMachado()) sfx.axeHit?.(true, a.pos); else somSoco(g.final || g.fimCombo);
  G.shake = Math.max(G.shake || 0, g.final ? 0.55 : g.fimCombo ? 0.3 : 0.14);
  hitStop(g.final ? 0.12 : g.fimCombo ? 0.08 : 0.05);
  G.onHitMarker?.();
  // combo e foco
  st.combo++; st.comboT = 2.5; st.foco = Math.min(100, st.foco + (g.fimCombo ? 12 : 5) + (contra ? 10 : 0)); st.focoT = 4;
  if (contra) texto('CONTRA-ATAQUE', '#25f4ee');
}
function atordoar(a, seg) {
  if (a.K.boss) seg *= 0.4;
  if (a._stunAte == null) a._stayOrig = a.stay;
  a.stay = true; a._stunAte = Math.max(a._stunAte || 0, G.t + seg);
}

// ---------- esquiva (Z) ----------
function esquivar() {
  const P = G.player;
  if (!P || P.inCar || P.dead || P.swim || P.hook || st.esquiva || G.t < st.esqCd || G.paused) return;
  if (G.heroi?.on || P.flying) return; // herói/voando: Z é supervelocidade, não esquiva
  const k = G.keys, fwd = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), side = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
  const cf = new V3(Math.sin(G.camYaw + Math.PI), 0, Math.cos(G.camYaw + Math.PI)), cr = new V3(-cf.z, 0, cf.x);
  let dir = cf.clone().multiplyScalar(fwd).add(cr.clone().multiplyScalar(side));
  if (dir.lengthSq() < 0.01) { // sem direção: foge do perigo (ou para trás)
    const p = st.perigo?.a; dir = p ? new V3(P.pos.x - p.pos.x, 0, P.pos.z - p.pos.z) : cf.clone().multiplyScalar(-1);
    if (p) dir.add(cr.clone().multiplyScalar(Math.random() < 0.5 ? 0.8 : -0.8)); // de lado, como no Spider-Man
  }
  dir.normalize();
  st.esquiva = { dir, t: 0, dur: 0.3 }; st.esqCd = G.t + 0.45; st.inv = G.t + 0.42; st.ataque = null;
  somVento(false);
  // perfeita: apertou dentro da janela do aviso
  if (st.perigo && st.perigo.tempo < 0.5) {
    const at = st.perigo.a; atordoar(at, 1.3);
    st.contra = G.t + 2.5; st.foco = Math.min(100, st.foco + 25); st.focoT = 4;
    lento(0.3, 0.55); somPerfeito(); texto('ESQUIVA PERFEITA', '#25f4ee');
    FX.glow({ pos: P.pos.clone().setY(1.2), size: 1.5, endSize: 5, life: 0.35, alpha: 0.5, color: 0x25f4ee, keep: true });
    st.perigo = null;
  }
}
addEventListener('keydown', e => {
  if (!G.started || G.paused || document.activeElement?.tagName === 'INPUT') return;
  if (e.code === 'KeyZ' && !e.repeat) esquivar();
  if (e.code === 'KeyR' && !e.repeat && corpoACorpo() && !G.player.inCar) {
    const P = G.player;
    if (st.foco >= 50 && P.hp < 100) { st.foco -= 50; P.hp = Math.min(100, P.hp + 40); texto('+40 VIDA', '#30d158'); FX.glow({ pos: P.pos.clone().setY(1.2), size: 1, endSize: 3, life: 0.5, alpha: 0.6, color: 0x30d158, keep: true }); tom(500, 900, 0.3, 0.12, 'triangle'); }
    else texto(P.hp >= 100 ? 'VIDA CHEIA' : 'FOCO INSUFICIENTE', '#888');
  }
});
// invencível durante a esquiva
const dano0 = Player.prototype.damage;
Player.prototype.damage = function (n, src) { if (this === G.player && G.t < st.inv) return; return dano0.call(this, n, src); };

// ---------- poses (por cima da animação, a cada quadro) ----------
function mirar(bone, dir, w) {
  if (!bone || w <= 0.001) return;
  bone.parent.getWorldQuaternion(_qp); bone.getWorldQuaternion(_qc);
  _qa.setFromUnitVectors(UP, _d.copy(dir).normalize()); _qc.slerp(_qa, Math.min(1, w));
  bone.quaternion.copy(_qp.invert().multiply(_qc)); bone.updateMatrixWorld(true);
}
function torcer(bone, ang) { if (bone && ang) { bone.quaternion.multiply(_qt.setFromAxisAngle(UP, ang)); bone.updateMatrixWorld(true); } }
// nomes do esqueleto Mixamo (robô/soldado) e do esqueleto Unreal (homem de preto)
const APELIDO = { upperarm_r: 'RightArm', lowerarm_r: 'RightForeArm', upperarm_l: 'LeftArm', lowerarm_l: 'LeftForeArm', thigh_r: 'RightUpLeg', calf_r: 'RightLeg', spine_02: 'Spine1' };
const ossos = m => m._ossosCombo ||= (() => { const o = {}; m.root.traverse(b => { if (b.isBone) { const n = b.name.replace(/^mixamorig:?/, ''); o[APELIDO[n] || n] = b; } }); return o; })();
function peso(t, g) {
  const sub = Math.min(1, t / g.impacto), segura = g.impacto + 0.06;
  if (t < g.impacto) return sub * sub * (3 - 2 * sub);
  if (t < segura) return 1;
  return Math.max(0, 1 - (t - segura) / (g.dur - segura));
}
function pose(m, nome, w, u, yaw) {
  const o = ossos(m); if (!o.RightArm) return;
  m.root.updateMatrixWorld(true);
  const f = new V3(Math.sin(yaw), 0, Math.cos(yaw)), r = new V3(-Math.cos(yaw), 0, Math.sin(yaw)), up = UP;
  const D = (a, b, c) => new V3().addScaledVector(f, a).addScaledVector(r, b).addScaledVector(up, c);
  const guardaL = () => { mirar(o.LeftArm, D(0.55, 0.15, -0.7), w); mirar(o.LeftForeArm, D(0.4, 0.3, 0.85), w); };
  const guardaR = () => { mirar(o.RightArm, D(0.55, -0.15, -0.7), w); mirar(o.RightForeArm, D(0.4, -0.3, 0.85), w); };
  if (nome === 'jabR') { torcer(o.Spine1, 0.4 * w); mirar(o.RightArm, D(1, -0.15, 0.06), w); mirar(o.RightForeArm, D(1, -0.1, 0.04), w); guardaL(); }
  else if (nome === 'jabL') { torcer(o.Spine1, -0.45 * w); mirar(o.LeftArm, D(1, 0.15, 0.06), w); mirar(o.LeftForeArm, D(1, 0.1, 0.04), w); guardaR(); }
  else if (nome === 'gancho') { torcer(o.Spine1, 0.55 * w); mirar(o.RightArm, D(0.7, -0.25, -0.35), w); mirar(o.RightForeArm, D(0.35, -0.1, 0.95), w); guardaL(); }
  else if (nome === 'chute') { mirar(o.RightUpLeg, D(0.95, 0, 0.3), w); mirar(o.RightLeg, D(1, 0, 0.18), w); guardaL(); guardaR(); }
  else if (nome === 'giro') {
    // giro completo com a perna esticada para o lado
    const ang = Math.min(1, u * 1.6) * Math.PI * 2; m.body.rotation.y = ang;
    const fy = yaw + ang, f2 = new V3(Math.sin(fy), 0, Math.cos(fy)), r2 = new V3(-Math.cos(fy), 0, Math.sin(fy));
    const legW = Math.sin(Math.min(1, u * 1.6) * Math.PI);
    mirar(o.RightUpLeg, r2.clone().multiplyScalar(0.9).add(new V3(0, 0.35, 0)), legW); mirar(o.RightLeg, r2.clone().add(new V3(0, 0.3, 0)), legW);
    mirar(o.LeftArm, f2.clone().multiplyScalar(-0.3).add(r2.clone().multiplyScalar(0.8)).add(new V3(0, 0.1, 0)), legW);
  }
}

// tempo de jogo (pausa junto com o jogo): tranco, atordoamento e sentido de perigo
function passoCombate(dt, P) {
  if (lentoAte && performance.now() > lentoAte) { if (G.slowmo === lentoVal) G.slowmo = 1; lentoAte = 0; }
  for (const a of G.actors) {
    if (a._kb) { const k = a._kb; a.pos.x += k.x * dt; a.pos.z += k.z * dt; collideCircle(a.pos, a.radius || 0.4, 0, true); k.t -= dt; if (k.t <= 0) a._kb = null; }
    if (a._stunAte != null && (G.t > a._stunAte || a.dead)) { a.stay = a._stayOrig; a._stunAte = null; }
  }
  // sentido de perigo: o golpe/tiro inimigo mais próximo de acontecer
  let p = null;
  if (!P.dead && !P.inCar) for (const a of G.actors) {
    if (a.dead || !a.hostile || a._stunAte != null) continue;
    const d = Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z); let t;
    if (a.K.ranged) { if (d > 45 || a.los === false) continue; t = Math.max(0, a.fireCd ?? 9); } // [combate] atrás da parede não "avisa" (antes o 〰 e o bipe tocavam o tiroteio inteiro)
    else { if (d > (a.K.reach || 1.5) + 1.2) continue; t = Math.max(0, a.meleeCd ?? 9); }
    if (t < 0.7 && (!p || t < p.tempo)) p = { a, tempo: t };
  }
  st.perigo = p;
  // golpe final no botão direito (com soco/machado)
  const dir = G.mouse.right;
  if (dir && !st.dirAnt && corpoACorpo() && !P.inCar && !P.dead) golpeFinal(P);
  st.dirAnt = dir;
}
function comboPose(m, dt) {
  const P = G.player; if (!P) return;
  passoCombate(dt, P);
  if (P.inCar) { if (m.body.rotation.y) m.body.rotation.y = 0; return; }
  // esquiva: deslize rápido e baixo
  const E = st.esquiva;
  if (E) {
    E.t += dt; const u = Math.min(1, E.t / E.dur), v = 2 * 5 / E.dur * (1 - u);
    P.pos.x += E.dir.x * v * dt; P.pos.z += E.dir.z * v * dt; collideCircle(P.pos, P.radius, P.pos.y + 0.05);
    m.root.position.copy(P.pos); m.body.position.y = -0.45 * Math.sin(Math.PI * u);
    if (u >= 1) st.esquiva = null;
  }
  const A = st.ataque;
  if (!A) { if (m.body.rotation.y) m.body.rotation.y = 0; return; }
  A.t += dt;
  const g = A.g, a = A.alvo;
  // vira e "voa" até o alvo antes do impacto
  if (a && !a.dead) {
    const dx = a.pos.x - P.pos.x, dz = a.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz); P.yaw = yaw;
    if (d > 1.3 && A.t < g.impacto + 0.03) { const s = Math.min(d - 1.25, (g.final ? 30 : 24) * dt); P.pos.x += dx / d * s; P.pos.z += dz / d * s; collideCircle(P.pos, P.radius, P.pos.y + 0.05); }
    m.root.position.copy(P.pos); m.root.rotation.y = yaw;
  }
  if (!A.hit && A.t >= g.impacto) { A.hit = true; impacto(P, A); }
  pose(m, g.pose, peso(A.t, g), Math.min(1, A.t / g.dur), P.yaw);
  if (A.t >= g.dur) { st.ataque = null; m.body.rotation.y = 0; }
}

// ---------- a cada quadro: perigo, tranco, atordoamento, HUD ----------
let pingAnt = false;
onFrame(dt => {
  const P = G.player, h = H();
  if (lentoAte && performance.now() > lentoAte) { if (G.slowmo === lentoVal) G.slowmo = 1; lentoAte = 0; }
  if (!P || !G.started) return;
  // [combate] fim do atordoamento também com o jogador no carro, morto ou no gancho (o passoCombate só roda a pé:
  // antes o policial atordoado/cego ficava parado para sempre se você entrasse num carro)
  if (P.inCar || P.dead || P.hook || P.ride) { for (const a of G.actors) if (a._stunAte != null && (G.t > a._stunAte || a.dead)) { a.stay = a._stayOrig; a._stunAte = null; } st.perigo = null; }
  const p = st.perigo;
  if (p && G.camera) {
    const s = P.pos.clone().setY(P.pos.y + 2.35).project(G.camera);
    h.perigo.style.left = (s.x * 0.5 + 0.5) * innerWidth + 'px'; h.perigo.style.top = (-s.y * 0.5 + 0.5) * innerHeight + 'px';
    h.perigo.style.opacity = s.z < 1 ? 1 : 0; h.perigo.classList.toggle('agora', p.tempo < 0.5);
    if (!pingAnt && (corpoACorpo() || !p.a.K.ranged)) somPerigo(); // bipe só quando dá para esquivar de verdade (soco/machado ou bicho chegando)
  } else h.perigo.style.opacity = 0;
  pingAnt = !!p;
  // HUD
  if ((st.comboT -= dt) <= 0 && st.combo) st.combo = 0;
  h.combo.innerHTML = st.combo >= 2 ? `x${st.combo}<small>COMBO</small>` : ''; h.combo.style.opacity = st.combo >= 2 ? 1 : 0;
  st.focoT -= dt;
  h.foco.style.opacity = !P.inCar && (corpoACorpo() || st.focoT > 0) ? 1 : 0;
  h.focoBar.style.width = st.foco + '%'; h.foco.classList.toggle('cheio', st.foco >= 50);
  if (textoT > 0 && (textoT -= 1 / 60) <= 0) h.texto.style.opacity = 0;
});

G.combo = { ataque, estado: st };
G.comboPose = comboPose;
