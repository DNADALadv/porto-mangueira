// =====================================================================================
// FÍSICA DE VERDADE (Jolt Physics — o motor de Horizon Forbidden West / Death Stranding 2)
//
// Biblioteca: JoltPhysics.js 1.1.2 (MIT, github.com/jrouwe/JoltPhysics.js) em /jogo/lib/jolt/.
// Carrega PREGUIÇOSO: só ~3 s depois de o jogo começar e nunca no modo leve (G.leve / celular),
// a não ser com ?fisica=1. ?fisica=0 desliga.
//
// Um mundo Jolt pequeno que anda junto com o jogador:
//  • chão (cidade plana + calçadas + terreno/ilhas em volta) e as caixas de colisão do mundo por perto;
//  • jogador, carros e pessoas perto viram corpos "cinemáticos": empurram e atropelam o que é solto;
//  • objetos soltos nas calçadas: barris, barris explosivos (vermelhos: atire!), cones, caixotes,
//    lixeiras — voam com explosões, tiros e batidas e dormem quando param;
//  • carro que explode solta capô, portas, rodas e para-choque que quicam de verdade;
//  • ragdoll Jolt opcional (cápsula com giro e colisão real) por cima do ragdoll.js: G.fisica.ragdollJolt = true/false.
//
// API: G.fisica.addCaixa(pos, tipo, {yaw}), G.fisica.addPedaco(pos, tamanho, cor, vel, giro, vida),
//      G.fisica.explosao(pos, força = 1, raio = 10), G.fisica.empurrar(pos, dir, força, raio), G.fisica.stats()
// =====================================================================================
import { G, THREE } from '../engine.js';
import { Actor } from '../actors.js';
import { Car } from '../vehicles.js';
import { groundAt, collideCircle, HALF, N, STEP, ROAD, BLOCK } from '../world.js';
import { explode } from '../weapons.js';
import { bus, onFrame, rnd, floorAt } from './fx.js';

const qs = new URLSearchParams(location.search);
const QUER = qs.get('fisica'), LIGADO = QUER === '1' || (QUER !== '0' && !G.leve && !G.celular);
const WALK = 0.22, CELL = 24;
const L_STATIC = 0, L_MOVING = 1, L_DEBRIS = 2;

let J = null, jolt = null, BI = null, PS = null, carregando = false;
let _v = null, _v2 = null, _r = null, _q = null; // rascunhos dentro do wasm (sem alocar por quadro)
const _cor = new THREE.Color(), tv = new THREE.Vector3(), tq = new THREE.Quaternion(), tm = new THREE.Matrix4(), ts = new THREE.Vector3(), UPY = new THREE.Vector3(0, 1, 0);

const F = G.fisica = {
  pronto: false, ragdollJolt: true, ms: 0,
  addCaixa: () => null, addPedaco: () => null, explosao: () => {}, empurrar: () => {},
  stats: () => ({ pronto: F.pronto }),
};

// ------------------------------------------------------------------ texturas geradas
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const noise = (x, w, h, a) => { for (let i = 0; i < w * h / 6; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * a})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } };
function texBarril(base, faixa) {
  return canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (const y of [0.18, 0.5, 0.82]) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, y * h - 3, w, 6); x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(0, y * h - 3, w, 2); }
    if (faixa) { x.fillStyle = faixa; x.fillRect(0, 0.3 * h, w, 0.14 * h); x.fillStyle = '#111'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center'; x.fillText('⚠ INFLAMÁVEL', w / 2, 0.42 * h); }
    noise(x, w, h, 0.25);
    x.fillStyle = 'rgba(120,60,20,.35)'; for (let i = 0; i < 10; i++) x.fillRect(Math.random() * w, Math.random() * h, 3 + Math.random() * 8, 2 + Math.random() * 10); // ferrugem
  });
}
function texCaixote() {
  return canvasTex(128, 128, (x, w, h) => {
    x.fillStyle = '#9a6a3a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#8c5f33' : '#a87443'; x.fillRect(0, i * h / 6, w, h / 6 - 2); }
    x.strokeStyle = '#5b3a1c'; x.lineWidth = 12; x.strokeRect(6, 6, w - 12, h - 12);
    x.beginPath(); x.moveTo(10, 10); x.lineTo(w - 10, h - 10); x.stroke();
    noise(x, w, h, 0.2);
  });
}
function texCone() {
  return canvasTex(64, 128, (x, w, h) => {
    x.fillStyle = '#ff5a12'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#f4f4f4'; x.fillRect(0, h * 0.28, w, h * 0.14); x.fillRect(0, h * 0.55, w, h * 0.1);
    noise(x, w, h, 0.12);
  });
}

// ------------------------------------------------------------------ tipos de objeto solto
// forma: ['cyl', meiaAltura, raio] | ['box', hx, hy, hz]
const TIPOS = {
  barril:    { forma: ['cyl', 0.45, 0.3], massa: 22, atrito: 0.6, quique: 0.25, cor: ['#2f5d8a', '#3d6b3a', '#5a5a5a'] },
  explosivo: { forma: ['cyl', 0.45, 0.3], massa: 30, atrito: 0.6, quique: 0.2, hp: 3 },
  cone:      { forma: ['cyl', 0.36, 0.2], massa: 2.5, atrito: 0.8, quique: 0.15 },
  caixote:   { forma: ['box', 0.4, 0.4, 0.4], massa: 14, atrito: 0.7, quique: 0.15 },
  lixeira:   { forma: ['cyl', 0.42, 0.28], massa: 7, atrito: 0.6, quique: 0.3, cor: ['#2f6b3a'] },
  pedaco:    { forma: ['box', 0.5, 0.5, 0.5], massa: 1, atrito: 0.7, quique: 0.2, debris: true }, // escalado por objeto
  roda:      { forma: ['cylx', 0.13, 0.34], massa: 18, atrito: 0.9, quique: 0.35, debris: true },
};
const IM = {}; // tipo -> { mesh, livres[], cap }
function criaMalhas() {
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.25, ...o });
  const cyl = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16, 1);
  const def = {
    barril: [cyl, std({ map: texBarril('#c8c8c8') }), 96],
    explosivo: [cyl, std({ map: texBarril('#b3170f', '#f2c40c') }), 48],
    cone: [new THREE.ConeGeometry(0.2, 0.72, 14, 1, false).translate(0, 0.0, 0), std({ map: texCone(), roughness: 0.5, metalness: 0 }), 96],
    caixote: [new THREE.BoxGeometry(0.8, 0.8, 0.8), std({ map: texCaixote(), roughness: 0.85, metalness: 0 }), 64],
    lixeira: [new THREE.CylinderGeometry(0.3, 0.26, 0.84, 14, 1), std({ roughness: 0.55, metalness: 0.1 }), 48],
    pedaco: [new THREE.BoxGeometry(1, 1, 1), std({ roughness: 0.7, metalness: 0.35 }), 220],
    roda: [new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18, 1).rotateZ(Math.PI / 2), std({ color: 0x151515, roughness: 0.9, metalness: 0 }), 40],
  };
  // base do cone (quadrada preta) junta na mesma malha seria outra geometria: deixamos simples
  for (const [k, [geo, mat, cap]] of Object.entries(def)) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = cap; m.frustumCulled = false;
    m.castShadow = true; m.receiveShadow = true; m.name = 'fisica-' + k;
    tm.makeScale(0, 0, 0); for (let i = 0; i < cap; i++) m.setMatrixAt(i, tm);
    if (k !== 'explosivo' && k !== 'cone' && k !== 'caixote') { m.setColorAt(0, new THREE.Color(1, 1, 1)); for (let i = 0; i < cap; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); }
    G.scene.add(m);
    IM[k] = { mesh: m, livres: Array.from({ length: cap }, (_, i) => cap - 1 - i), cap, sujo: true };
  }
}

// ------------------------------------------------------------------ formas compartilhadas (com AddRef: não somem)
const FORMAS = new Map();
function forma(f) {
  const k = f.join(':'); let s = FORMAS.get(k); if (s) return s;
  if (f[0] === 'box') s = new J.BoxShape(new J.Vec3(f[1], f[2], f[3]), Math.min(0.05, f[1] * 0.3, f[2] * 0.3, f[3] * 0.3), null);
  else if (f[0] === 'cyl') s = new J.CylinderShape(f[1], f[2], 0.04, null);
  else if (f[0] === 'cylx') { // cilindro deitado (roda)
    const st = new J.RotatedTranslatedShapeSettings(new J.Vec3(0, 0, 0), new J.Quat(0, 0, Math.SQRT1_2, Math.SQRT1_2), new J.CylinderShapeSettings(f[1], f[2], 0.04));
    s = st.Create().Get();
  } else if (f[0] === 'cap') s = new J.CapsuleShape(f[1], f[2], null);
  s.AddRef(); FORMAS.set(k, s); return s;
}

// ------------------------------------------------------------------ corpos
const ents = new Set();          // objetos dinâmicos nossos
const porId = new Map();         // BodyID (número) -> ent
let nDebris = 0;
function criaCorpo(shape, x, y, z, quat, tipoMov, layer, o = {}) {
  _r.Set(x, y, z); _q.Set(quat.x, quat.y, quat.z, quat.w);
  const cs = new J.BodyCreationSettings(shape, _r, _q, tipoMov, layer);
  if (o.massa) { cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; cs.mMassPropertiesOverride.mMass = o.massa; }
  cs.mFriction = o.atrito ?? 0.6; cs.mRestitution = o.quique ?? 0.2;
  cs.mLinearDamping = o.amortece ?? 0.12; cs.mAngularDamping = o.amorteceGiro ?? 0.35;
  if (o.rapido) cs.mMotionQuality = J.EMotionQuality_LinearCast;
  const body = BI.CreateBody(cs); J.destroy(cs);
  BI.AddBody(body.GetID(), tipoMov === J.EMotionType_Static ? J.EActivation_DontActivate : J.EActivation_Activate);
  return body;
}
function tiraCorpo(body) { const id = body.GetID(); BI.RemoveBody(id); BI.DestroyBody(id); }

function addEnt(tipo, x, y, z, quat, o = {}) {
  if (!F.pronto) return null;
  const T = TIPOS[tipo], im = IM[tipo];
  if (T.debris) { if (nDebris >= 90) velhoDebris(); }
  if (!im.livres.length) return null;
  let f = T.forma, massa = T.massa, esc = null;
  if (tipo === 'pedaco') { // caixa do tamanho pedido
    const s = o.tamanho || ts.set(0.5, 0.1, 0.5);
    f = ['box', +(Math.max(0.05, s.x / 2)).toFixed(2), +(Math.max(0.05, s.y / 2)).toFixed(2), +(Math.max(0.05, s.z / 2)).toFixed(2)];
    massa = Math.max(1, s.x * s.y * s.z * (o.densidade || 700)); esc = new THREE.Vector3(f[1] * 2, f[3 - 1] * 2, f[3] * 2);
  }
  const body = criaCorpo(forma(f), x, y, z, quat || tq.identity(), J.EMotionType_Dynamic, T.debris ? L_DEBRIS : L_MOVING,
    { massa, atrito: T.atrito, quique: T.quique, rapido: !!o.rapido });
  const idx = im.livres.pop();
  const e = { tipo, body, id: body.GetID(), im, idx, pos: new THREE.Vector3(x, y, z), quat: (quat || tq.identity()).clone(), esc, massa,
    r: tipo === 'pedaco' ? Math.max(esc.x, esc.y, esc.z) * 0.6 : (f[0] === 'box' ? f[1] * 1.5 : Math.max(f[1], f[2]) + 0.05),
    hp: T.hp || 0, debris: !!T.debris, vida: o.vida || 0, idade: 0, casa: o.casa ?? null, fade: 1, ativo: true };
  if (o.cor != null && im.mesh.instanceColor) { im.mesh.setColorAt(idx, _cor.set(o.cor)); im.mesh.instanceColor.needsUpdate = true; }
  if (o.vel) { _v.Set(o.vel.x, o.vel.y, o.vel.z); BI.SetLinearVelocity(e.id, _v); }
  if (o.giro) { _v.Set(o.giro.x, o.giro.y, o.giro.z); BI.SetAngularVelocity(e.id, _v); }
  ents.add(e); porId.set(e.id.GetIndexAndSequenceNumber(), e); if (e.debris) nDebris++;
  desenha(e); return e;
}
function remEnt(e) {
  if (!ents.has(e)) return;
  ents.delete(e); porId.delete(e.id.GetIndexAndSequenceNumber()); if (e.debris) nDebris--;
  tiraCorpo(e.body);
  tm.makeScale(0, 0, 0); e.im.mesh.setMatrixAt(e.idx, tm); e.im.sujo = true; e.im.livres.push(e.idx);
}
function velhoDebris() { let v = null; for (const e of ents) if (e.debris && (!v || e.idade > v.idade)) v = e; if (v) remEnt(v); }
function desenha(e) {
  ts.set(1, 1, 1); if (e.esc) ts.copy(e.esc); if (e.fade < 1) ts.multiplyScalar(Math.max(0.001, e.fade));
  tm.compose(e.pos, e.quat, ts); e.im.mesh.setMatrixAt(e.idx, tm); e.im.sujo = true;
}

// ------------------------------------------------------------------ mundo estático perto do jogador
const estaticos = new Map(); // collider -> body
const lajes = new Map();     // "bx,bz" -> body (calçada da quadra, 22 cm)
let chaoCidade = null, terreno = null, terrenoC = null;
function sincEstatico(px, pz) {
  const W = G.world; if (!W?.grid) return;
  const R = 55, quer = new Set();
  for (let cx = Math.floor((px - R) / CELL); cx <= Math.floor((px + R) / CELL); cx++)
    for (let cz = Math.floor((pz - R) / CELL); cz <= Math.floor((pz + R) / CELL); cz++)
      for (const b of W.grid.get(cx * 10007 + cz) || []) if (!b.interior && !b.destrutivel && b.h > 0 && b.x1 - b.x0 < 400 && b.z1 - b.z0 < 400) quer.add(b);
  let novos = 0;
  for (const b of quer) {
    if (estaticos.has(b) || novos > 80) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, base = Math.min(groundAt(cx, cz, -60), b.h - 0.4) - 1.5;
    const hx = Math.max(0.05, (b.x1 - b.x0) / 2), hy = Math.max(0.1, (b.h - base) / 2), hz = Math.max(0.05, (b.z1 - b.z0) / 2);
    const sh = new J.BoxShape(new J.Vec3(hx, hy, hz), 0.02, null);
    estaticos.set(b, criaCorpo(sh, cx, base + hy, cz, tq.identity(), J.EMotionType_Static, L_STATIC, { atrito: 0.7, quique: 0.1 }));
    novos++;
  }
  for (const [b, body] of estaticos) if (!quer.has(b) || b.h <= 0) { tiraCorpo(body); estaticos.delete(b); }
  // calçadas: cada quadra é uma laje de 22 cm
  const k0 = i => -HALF + ROAD + i * STEP;
  const ix = Math.floor((px + HALF) / STEP), iz = Math.floor((pz + HALF) / STEP), querL = new Set();
  for (let a = ix - 2; a <= ix + 2; a++) for (let c = iz - 2; c <= iz + 2; c++) {
    if (a < 0 || c < 0 || a >= N || c >= N) continue;
    const k = a + ',' + c; querL.add(k); if (lajes.has(k)) continue;
    const sh = new J.BoxShape(new J.Vec3(BLOCK / 2, 0.5, BLOCK / 2), 0.02, null);
    lajes.set(k, criaCorpo(sh, k0(a) + BLOCK / 2, WALK - 0.5, k0(c) + BLOCK / 2, tq.identity(), J.EMotionType_Static, L_STATIC, { atrito: 0.75, quique: 0.1 }));
  }
  for (const [k, body] of lajes) if (!querL.has(k)) { tiraCorpo(body); lajes.delete(k); }
  // terreno fora da cidade (montanhas, praia, ilhas): malha de 120 m refeita quando o jogador se afasta
  const foraCidade = Math.abs(px) > HALF - 60 || Math.abs(pz) > HALF - 60;
  if (foraCidade && (!terrenoC || Math.hypot(px - terrenoC.x, pz - terrenoC.z) > 35)) {
    if (terreno) tiraCorpo(terreno);
    const S = 120, st = 3, n = S / st, ox = Math.round(px / st) * st - S / 2, oz = Math.round(pz / st) * st - S / 2;
    const hs = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) hs[i * (n + 1) + j] = groundAt(ox + j * st, oz + i * st, -60);
    const tl = new J.TriangleList(); tl.resize(n * n * 2); let t = 0;
    const put = (tri, a, j, i) => { const v = tri.get_mV(a); v.x = ox + j * st; v.y = hs[i * (n + 1) + j]; v.z = oz + i * st; };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let tr = tl.at(t++); put(tr, 0, j, i); put(tr, 1, j, i + 1); put(tr, 2, j + 1, i);
      tr = tl.at(t++); put(tr, 0, j + 1, i); put(tr, 1, j, i + 1); put(tr, 2, j + 1, i + 1);
    }
    const ms = new J.MeshShapeSettings(tl, new J.PhysicsMaterialList()); const res = ms.Create();
    if (res.IsValid()) terreno = criaCorpo(res.Get(), 0, 0, 0, tq.identity(), J.EMotionType_Static, L_STATIC, { atrito: 0.8, quique: 0.1 });
    else terreno = null;
    J.destroy(tl); J.destroy(ms);
    terrenoC = { x: px, z: pz };
  }
}

// ------------------------------------------------------------------ jogador, carros e pessoas (cinemáticos)
const cine = new Map(); // obj -> { body, tipo }
function sincCinematico(dt, px, pz) {
  const vivos = new Set();
  const mov = (obj, sh, x, y, z, yaw) => {
    vivos.add(obj); tq.setFromAxisAngle(UPY, yaw || 0);
    let c = cine.get(obj);
    if (!c) { c = { body: criaCorpo(sh, x, y, z, tq, J.EMotionType_Kinematic, L_MOVING, { atrito: 0.5, quique: 0.1 }) }; cine.set(obj, c); return; }
    _r.Set(x, y, z); _q.Set(tq.x, tq.y, tq.z, tq.w);
    const p = c.body.GetPosition(), salto = Math.abs(p.GetX() - x) + Math.abs(p.GetZ() - z) + Math.abs(p.GetY() - y);
    if (salto > 6) BI.SetPositionAndRotation(c.body.GetID(), _r, _q, J.EActivation_DontActivate); // teleporte: não arremessa nada
    else BI.MoveKinematic(c.body.GetID(), _r, _q, Math.max(dt, 1 / 120));
  };
  const P = G.player;
  if (P && !P.inCar && !P.dead) mov(P, forma(['cap', 0.5, 0.38]), P.pos.x, P.pos.y + 0.9, P.pos.z, 0);
  for (const c of G.cars) {
    if (!c.T || c.heli || c.T.heli || c.T.boat) continue;
    if (Math.abs(c.pos.x - px) > 60 || Math.abs(c.pos.z - pz) > 60) continue;
    const T = c.T, y = c.model?.position.y ?? 0;
    mov(c, forma(['box', +(T.w / 2).toFixed(2), +((T.h || 1.5) / 2).toFixed(2), +(T.l / 2).toFixed(2)]), c.pos.x, y + (T.h || 1.5) / 2 + 0.05, c.pos.z, c.yaw);
  }
  let n = 0;
  for (const a of G.actors) {
    if (n >= 24 || a.dead || a.rag || !a.model) continue;
    if (Math.abs(a.pos.x - px) > 30 || Math.abs(a.pos.z - pz) > 30) continue;
    const s = a.K?.scale || 1, r = Math.min(1.5, (a.radius || 0.4) * s);
    mov(a, forma(['cap', +Math.max(0.1, 0.9 * s - r).toFixed(2), +r.toFixed(2)]), a.pos.x, (a.pos.y || 0) + 0.9 * s, a.pos.z, 0); n++;
  }
  for (const [o, c] of cine) if (!vivos.has(o)) { tiraCorpo(c.body); cine.delete(o); }
}

// ------------------------------------------------------------------ objetos soltos nas calçadas (por quadra)
const quadras = new Map(); // "bx,bz" -> true
function semente(a, b) { let s = (a * 73856093 ^ b * 19349663) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function qtdPorQuadra() { const q = G.settings?.qualidade; return q === 'baixo' ? 2 : q === 'alto' || q === 'ultra' ? 5 : 4; }
function livre(x, z, r) { const t = { x, z }; return !collideCircle(t, r, 0.3, true) && Math.abs(t.x - x) < 1e-3 && Math.abs(t.z - z) < 1e-3; }
function povoaQuadra(b) {
  const rnd2 = semente(b.bx + 11, b.bz + 7), casa = b.bx + ',' + b.bz;
  const n = qtdPorQuadra() * (b.type === 'park' ? 0.5 : 1);
  for (let k = 0; k < n; k++) {
    const lado = Math.floor(rnd2() * 4), t = 0.15 + rnd2() * 0.7, o = 1.6 + rnd2() * 1.2; // na calçada (0,8 m = postes)
    const x0 = b.x0 - 4, x1 = b.x1 + 4, z0 = b.z0 - 4, z1 = b.z1 + 4;
    let x, z, along;
    if (lado === 0) { x = x0 + o; z = z0 + (z1 - z0) * t; along = 'z'; } else if (lado === 1) { x = x1 - o; z = z0 + (z1 - z0) * t; along = 'z'; }
    else if (lado === 2) { z = z0 + o; x = x0 + (x1 - x0) * t; along = 'x'; } else { z = z1 - o; x = x0 + (x1 - x0) * t; along = 'x'; }
    const r = rnd2(), y0 = WALK;
    const grupo = r < 0.22 ? 'barris' : r < 0.36 ? 'explosivo' : r < 0.56 ? 'cones' : r < 0.78 ? 'caixotes' : 'lixeira';
    const pts = [];
    if (grupo === 'barris') for (let i = 0; i < 3; i++) pts.push(['barril', i * 0.64, 0, 0.45]);
    else if (grupo === 'explosivo') { pts.push(['explosivo', 0, 0, 0.45]); if (rnd2() < 0.5) pts.push(['explosivo', 0.64, 0, 0.45]); }
    else if (grupo === 'cones') for (let i = 0; i < 4; i++) pts.push(['cone', i * 1.1, 0, 0.36]);
    else if (grupo === 'caixotes') { pts.push(['caixote', 0, 0, 0.4], ['caixote', 0.82, 0, 0.4]); if (rnd2() < 0.6) pts.push(['caixote', 0.41, 0.82, 0.4]); }
    else pts.push(['lixeira', 0, 0, 0.42]);
    let ok = true;
    for (const p of pts) { const px = along === 'x' ? x + p[1] : x, pz = along === 'z' ? z + p[1] : z; if (!livre(px, pz, 0.45)) { ok = false; break; } }
    if (!ok) continue;
    const yaw = rnd2() * 6.28;
    for (const p of pts) {
      const px = along === 'x' ? x + p[1] : x, pz = along === 'z' ? z + p[1] : z;
      const q = p[0] === 'caixote' || p[0] === 'barril' ? tq.setFromAxisAngle(UPY, yaw + rnd2() * 0.3) : tq.identity();
      const e = addEnt(p[0], px, y0 + p[3] + p[2] + 0.01, pz, q, { casa, cor: p[0] === 'barril' ? TIPOS.barril.cor[Math.floor(rnd2() * 3)] : p[0] === 'lixeira' ? '#2f6b3a' : null });
      if (e) BI.DeactivateBody(e.id); // nasce dormindo: custo zero até alguém encostar
    }
  }
}
function sincQuadras(px, pz) {
  const W = G.world; if (!W?.blocks) return;
  const cx = b => (b.x0 + b.x1) / 2, cz = b => (b.z0 + b.z1) / 2;
  let novos = 0;
  for (const b of W.blocks) {
    const k = b.bx + ',' + b.bz, d = Math.hypot(cx(b) - px, cz(b) - pz);
    if (d < 85 && !quadras.has(k) && novos < 1) { quadras.set(k, true); povoaQuadra(b); novos++; }
    else if (d > 150 && quadras.has(k)) { quadras.delete(k); for (const e of [...ents]) if (e.casa === k) remEnt(e); }
  }
}

// ------------------------------------------------------------------ explosões, tiros, carros explodindo
function explosao(pos, forca = 1, raio = 10) {
  if (!F.pronto) return;
  for (const e of [...ents]) {
    const dx = e.pos.x - pos.x, dy = e.pos.y - pos.y, dz = e.pos.z - pos.z, d = Math.hypot(dx, dy, dz);
    if (d > raio) continue;
    const k = (1 - d / raio) * forca, inv = 1 / Math.max(0.3, d);
    const dv = Math.min(26, 20 * k + 3);
    _v.Set(dx * inv * dv * e.massa, (Math.max(0.35, dy * inv) * dv + 5 * k) * e.massa, dz * inv * dv * e.massa);
    BI.AddImpulse(e.id, _v);
    _v.Set(rnd(-1, 1) * e.massa * 3 * k, rnd(-1, 1) * e.massa * 3 * k, rnd(-1, 1) * e.massa * 3 * k); BI.AddAngularImpulse(e.id, _v);
    BI.ActivateBody(e.id);
    if (e.tipo === 'explosivo' && !e.pavio && d < raio * 0.55) e.pavio = 0.25 + Math.random() * 0.45; // reação em cadeia
  }
  for (const [a, r] of rags) {
    const dx = a.pos.x - pos.x, dz = a.pos.z - pos.z, d = Math.hypot(dx, dz); if (d > raio) continue;
    const k = (1 - d / raio) * forca; _v.Set(dx / Math.max(0.3, d) * 12 * k * 70, 9 * k * 70, dz / Math.max(0.3, d) * 12 * k * 70);
    BI.AddImpulse(r.body.GetID(), _v); BI.ActivateBody(r.body.GetID());
  }
}
function empurrar(pos, dir, forca = 1, raio = 3) {
  if (!F.pronto) return;
  for (const e of ents) {
    const d = e.pos.distanceTo(pos); if (d > raio) continue;
    _v.Set(dir.x * forca * e.massa, (dir.y + 0.3) * forca * e.massa, dir.z * forca * e.massa); BI.AddImpulse(e.id, _v); BI.ActivateBody(e.id);
  }
}
function estourar(e, autor) {
  if (!ents.has(e)) return;
  const p = e.pos.clone(); remEnt(e);
  explode(p, 5.5, 85, autor || null);
  for (let i = 0; i < 4; i++) addEnt('pedaco', p.x + rnd(-0.3, 0.3), p.y + 0.3, p.z + rnd(-0.3, 0.3), tq.random ? tq.set(Math.random(), Math.random(), Math.random(), Math.random()).normalize() : tq.identity(),
    { tamanho: ts.set(rnd(0.2, 0.5), 0.04, rnd(0.2, 0.5)), cor: '#7a1a10', vel: new THREE.Vector3(rnd(-8, 8), rnd(6, 13), rnd(-8, 8)), giro: new THREE.Vector3(rnd(-15, 15), rnd(-15, 15), rnd(-15, 15)), vida: 14, densidade: 300 });
}
bus.on('blast', b => { if (!b.direto) explosao(b.pos, 1, 11); }); // [chefe] weapons.explode já chama direto com o raio certo
const _seg = new THREE.Vector3(), _w = new THREE.Vector3();
bus.on('bulletImpact', info => {
  if (!F.pronto || !info?.origin || !info.end) return;
  const o = info.origin, dir = _seg.copy(info.end).sub(o), L = dir.length(); if (L < 1e-3) return; dir.divideScalar(L);
  let best = null, bt = Infinity;
  for (const e of ents) {
    _w.copy(e.pos).sub(o); const t = _w.dot(dir); if (t < 0 || t > L + 0.5) continue;
    const d2 = _w.lengthSq() - t * t; if (d2 < e.r * e.r && t < bt) { bt = t; best = e; }
  }
  if (!best) return;
  const hit = o.clone().addScaledVector(dir, bt), J1 = Math.min(best.massa * 3.5, 70) * (/escopeta|shotgun|sniper|50/.test(info.weaponId || '') ? 2 : 1);
  _v.Set(dir.x * J1, dir.y * J1 + J1 * 0.15, dir.z * J1); _r.Set(hit.x, hit.y, hit.z);
  BI.AddImpulse(best.id, _v, _r); BI.ActivateBody(best.id);
  G.spawnSpark?.(hit);
  if (best.tipo === 'explosivo' && --best.hp <= 0) estourar(best, info.isPlayer ? G.player : info.shooter);
});
// carro explodindo: capô, portas, rodas e para-choque saem voando
const _blowUp = Car.prototype.blowUp;
Car.prototype.blowUp = function () {
  const ja = this.wreck, cor = this.model?.userData?.paint?.color?.getHex?.() ?? 0x444444;
  const r = _blowUp.apply(this, arguments);
  if (!ja && this.wreck && F.pronto) try { destrocos(this, cor); } catch (e) { console.warn('[fisica] destroços', e); }
  return r;
};
function destrocos(c, cor) {
  const P = G.player.pos; if (Math.hypot(c.pos.x - P.x, c.pos.z - P.z) > 120) return;
  const T = c.T, y = (c.model?.position.y || 0) + (T.h || 1.5) * 0.7, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), sx = fz, sz = -fx;
  const q = tq.setFromAxisAngle(UPY, c.yaw).clone(), carv = '#1c1c1c';
  const voa = (s, up) => ({ vel: new THREE.Vector3(rnd(-5, 5) * s, rnd(7, 13) * up, rnd(-5, 5) * s), giro: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), vida: 28, rapido: true });
  const pecas = [
    ['pedaco', 0, T.l * 0.32, ts.clone().set(T.w * 0.85, 0.06, T.l * 0.28), cor, 1, 1.2],   // capô
    ['pedaco', 0, -T.l * 0.38, ts.clone().set(T.w * 0.8, 0.06, T.l * 0.18), cor, 1, 1],      // tampa traseira
    ['pedaco', -T.w / 2, 0, ts.clone().set(0.06, (T.h || 1.5) * 0.45, T.l * 0.3), cor, 1.5, 0.7], // portas
    ['pedaco', T.w / 2, 0, ts.clone().set(0.06, (T.h || 1.5) * 0.45, T.l * 0.3), cor, 1.5, 0.7],
    ['pedaco', 0, T.l / 2, ts.clone().set(T.w * 0.95, 0.18, 0.2), '#3a3a3a', 1.2, 0.6],     // para-choque
    ['pedaco', rnd(-0.5, 0.5), rnd(-1, 1), ts.clone().set(0.5, 0.25, 0.4), carv, 1.6, 0.8],   // pedaços do motor
    ['pedaco', rnd(-0.5, 0.5), rnd(-1, 1), ts.clone().set(0.35, 0.2, 0.3), carv, 1.6, 0.9],
  ];
  if (!T.bike) pecas.push(['roda', -T.w / 2, T.l * 0.33, null, null, 1.3, 0.8], ['roda', T.w / 2, -T.l * 0.33, null, null, 1.3, 0.7]);
  for (const [tipo, lx, lz, tam, cc, s, up] of pecas) {
    const o = voa(s, up); if (tam) { o.tamanho = tam; o.densidade = 600; } if (cc) o.cor = cc;
    const px = c.pos.x + lx * sx + lz * fx, pz = c.pos.z + lx * sz + lz * fz;
    o.vel.x += (px - c.pos.x) * 2.5; o.vel.z += (pz - c.pos.z) * 2.5;
    addEnt(tipo, px, y, pz, q, o);
  }
}

// ------------------------------------------------------------------ ragdoll Jolt (opcional, por cima do ragdoll.js)
const rags = new Map(); // actor -> { body, vAnt }
const _yaw = new THREE.Quaternion(), _inv = new THREE.Quaternion();
function ragHalf(R) { const upY = Math.abs(tv.set(0, 1, 0).applyQuaternion(R.q).y); return (R.hc * upY + 0.24 * Math.sqrt(Math.max(0, 1 - upY * upY))) * R.sy; }
function fimRag(a, sobreviveu) {
  const r = rags.get(a); if (r) { tiraCorpo(r.body); rags.delete(a); }
  const R = a.rag; if (!R) return;
  R.jolt = false; R.joltFim = !sobreviveu;
}
const _upd = Actor.prototype.update;
Actor.prototype.update = function (dt) {
  const R = this.rag;
  if (!R || !F.pronto || !F.ragdollJolt || R.joltFim || !this.model?.body) return _upd.call(this, dt);
  const P = G.player.pos;
  if (!rags.has(this)) {
    if (Math.hypot(this.pos.x - P.x, this.pos.z - P.z) > 60 || rags.size >= 10 || R.t > 0.2) return _upd.call(this, dt);
    const m = this.model, sy = R.sy || 1, hc = R.hc * sy, rr = 0.24 * sy;
    _yaw.setFromAxisAngle(UPY, m.root.rotation.y); tq.copy(_yaw).multiply(R.q);
    const body = criaCorpo(forma(['cap', +Math.max(0.15, hc - rr).toFixed(2), +rr.toFixed(2)]), this.pos.x, Math.max(R.y, floorAt(this.pos.x, this.pos.z, R.y) + hc * 0.6), this.pos.z, tq,
      J.EMotionType_Dynamic, L_MOVING, { massa: 70, atrito: 0.9, quique: 0.12, amortece: 0.15, amorteceGiro: 0.6, rapido: true });
    const id = body.GetID();
    _v.Set(R.v.x, R.v.y, R.v.z); BI.SetLinearVelocity(id, _v);
    tv.copy(R.w).applyQuaternion(tq); _v.Set(tv.x, tv.y, tv.z); BI.SetAngularVelocity(id, _v);
    rags.set(this, { body, vAnt: R.v.length(), parado: 0 }); R.jolt = true;
  }
  const r = rags.get(this), m = this.model, id = r.body.GetID();
  R.t += dt;
  const p = r.body.GetPosition(), q = r.body.GetRotation();
  this.pos.x = p.GetX(); this.pos.z = p.GetZ(); R.y = p.GetY();
  tq.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
  _inv.setFromAxisAngle(UPY, -m.root.rotation.y); R.q.copy(_inv).multiply(tq);
  const lv = r.body.GetLinearVelocity(), sp = Math.hypot(lv.GetX(), lv.GetY(), lv.GetZ()), av = r.body.GetAngularVelocity(), w = Math.hypot(av.GetX(), av.GetY(), av.GetZ());
  R.v.set(lv.GetX(), lv.GetY(), lv.GetZ());
  const gy = floorAt(this.pos.x, this.pos.z, R.y), ext = ragHalf(R);
  R.ground = R.y - ext <= gy + 0.12;
  if (R.ground) { // corpo não é bola: no chão arrasta e para de rolar (atrito do asfalto, como no ragdoll.js)
    const fr = Math.max(0, 1 - 5 * dt), fg = Math.max(0, 1 - 7 * dt);
    _v.Set(lv.GetX() * fr, lv.GetY(), lv.GetZ() * fr); _v2.Set(av.GetX() * fg, av.GetY() * fg, av.GetZ() * fg);
    BI.SetLinearAndAngularVelocity(id, _v, _v2);
  }
  if (r.vAnt - sp > 5) bus.emit('ragImpact', { actor: this, pos: new THREE.Vector3(this.pos.x, R.ground ? gy : R.y, this.pos.z), normal: R.ground ? UPY : tv.set(-R.v.x, 0, -R.v.z).normalize().clone(), speed: r.vAnt - sp, wall: !R.ground });
  r.vAnt = sp;
  // aplica no modelo (igual ao ragdoll.js: gira o corpo em volta do quadril)
  const hc = R.hc;
  m.body.quaternion.copy(R.q); tv.set(0, hc, 0).applyQuaternion(R.q); m.body.position.set(0, hc, 0).sub(tv);
  m.root.position.set(this.pos.x, R.y - hc * R.sy, this.pos.z);
  const k = R.ground ? Math.min(1, dt * 6) : Math.min(1, dt * 3);
  for (const l of this._limbs || []) {
    if (!R.ground) { tq.setFromEuler(new THREE.Euler(l.w.x * dt * 0.3, l.w.y * dt * 0.3, l.w.z * dt * 0.3)); l.o.quaternion.multiply(tq); if (Math.random() < dt * 3) l.w.negate(); }
    l.o.quaternion.slerp(l.rest, R.ground ? k : k * 0.25);
  }
  r.parado = R.ground && sp < 0.5 && w < 1.2 ? r.parado + dt : 0;
  if (this.dead) {
    this.deadT += dt;
    if (r.parado > 1.2 || R.t > 12 || !BI.IsActive(id)) { R.v.set(0, 0, 0); R.w.set(0, 0, 0); fimRag(this, false); }
  } else if (r.parado > 1.5) { // sobrevivente: devolve para o ragdoll.js, que levanta e foge
    R.v.set(0, 0, 0); R.w.set(0, 0, 0); R.ground = true; R.rest = 1.6; fimRag(this, true);
  }
};
// cadáver assentado pelo Jolt: fica parado (sem o "endireitar" do ragdoll antigo) e afunda devagar no fim
const _upd2 = Actor.prototype.update;
Actor.prototype.update = function (dt) {
  const R = this.rag;
  if (R && R.joltFim && this.dead) { this.deadT += dt; if (this.deadT > 18) this.model.root.position.y -= (this.deadT - 18) * 0.02; return; }
  return _upd2.call(this, dt);
};

// ------------------------------------------------------------------ laço
let tSinc = 0, tQuadra = 0, ultimo = 0;
onFrame((dt) => {
  if (!F.pronto) return;
  if (G.interior) return;
  const t0 = performance.now();
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos, px = pp.x, pz = pp.z;
  dt = Math.min(dt, 1 / 20);
  if ((tSinc -= dt) <= 0) { tSinc = 0.35; sincEstatico(px, pz); }
  if ((tQuadra -= dt) <= 0) { tQuadra = 0.25; sincQuadras(px, pz); }
  sincCinematico(dt, px, pz);
  // ragdolls de atores que sumiram
  for (const [a] of rags) if (!G.actors.includes(a) || !a.rag) fimRag(a, false);
  jolt.Step(dt, dt > 1 / 45 ? 2 : 1);
  for (const e of [...ents]) {
    e.idade += dt;
    const ativo = BI.IsActive(e.id);
    if (ativo || e.ativo) {
      const p = e.body.GetPosition(), q = e.body.GetRotation();
      e.pos.set(p.GetX(), p.GetY(), p.GetZ()); e.quat.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
      e.ativo = ativo; desenha(e);
    }
    if (e.pavio != null && (e.pavio -= dt) <= 0) { estourar(e, null); continue; }
    if (e.pos.y < -40 || Math.abs(e.pos.x - px) > 220 || Math.abs(e.pos.z - pz) > 220) { remEnt(e); continue; }
    if (e.debris && e.vida && e.idade > e.vida) { e.fade -= dt * 0.8; desenha(e); if (e.fade <= 0) remEnt(e); }
  }
  for (const k in IM) { const im = IM[k]; if (im.sujo) { im.mesh.instanceMatrix.needsUpdate = true; im.sujo = false; } }
  const ms = performance.now() - t0; F.ms = F.ms * 0.95 + ms * 0.05;
});

// ------------------------------------------------------------------ carga preguiçosa
async function iniciar() {
  if (carregando || F.pronto) return; carregando = true;
  try {
    const mod = await import('../lib/jolt/jolt-physics.wasm.js');
    J = await mod.default();
    const st = new J.JoltSettings(); st.mMaxWorkerThreads = 1; st.mMaxBodies = 2048; st.mMaxBodyPairs = 4096; st.mMaxContactConstraints = 2048;
    const of = new J.ObjectLayerPairFilterTable(3);
    of.EnableCollision(L_STATIC, L_MOVING); of.EnableCollision(L_STATIC, L_DEBRIS); of.EnableCollision(L_MOVING, L_MOVING); of.EnableCollision(L_MOVING, L_DEBRIS); of.EnableCollision(L_DEBRIS, L_DEBRIS);
    const bpS = new J.BroadPhaseLayer(0), bpM = new J.BroadPhaseLayer(1);
    const bp = new J.BroadPhaseLayerInterfaceTable(3, 2);
    bp.MapObjectToBroadPhaseLayer(L_STATIC, bpS); bp.MapObjectToBroadPhaseLayer(L_MOVING, bpM); bp.MapObjectToBroadPhaseLayer(L_DEBRIS, bpM);
    st.mObjectLayerPairFilter = of; st.mBroadPhaseLayerInterface = bp;
    st.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, of, 3);
    jolt = new J.JoltInterface(st); J.destroy(st);
    PS = jolt.GetPhysicsSystem(); BI = PS.GetBodyInterface();
    _v = new J.Vec3(0, 0, 0); _v2 = new J.Vec3(0, 0, 0); _r = new J.RVec3(0, 0, 0); _q = new J.Quat(0, 0, 0, 1);
    _v.Set(0, -9.81 * 1.6, 0); PS.SetGravity(_v); // gravidade "de jogo", combina com o resto
    // chão da cidade (asfalto, y = 0): uma laje grande
    chaoCidade = criaCorpo(new J.BoxShape(new J.Vec3(HALF + 12, 1, HALF + 15), 0.02, null), 0, -1, 2.5, tq.identity(), J.EMotionType_Static, L_STATIC, { atrito: 0.7, quique: 0.15 });
    criaMalhas();
    F.J = J; F.pronto = true;
    console.log('[fisica] Jolt Physics pronto');
  } catch (e) { console.warn('[fisica] Jolt não carregou — seguindo sem física extra', e); }
}
F.iniciar = iniciar;
F.addCaixa = (pos, tipo = 'caixote', o = {}) => addEnt(TIPOS[tipo] && !TIPOS[tipo].debris ? tipo : 'caixote', pos.x, pos.y ?? floorAt(pos.x, pos.z) + 0.6, pos.z, o.yaw ? tq.setFromAxisAngle(UPY, o.yaw) : tq.identity(), o);
F.addPedaco = (pos, tamanho, cor, vel, giro, vida = 20) => addEnt('pedaco', pos.x, pos.y, pos.z, tq.identity(), { tamanho, cor, vel, giro, vida, rapido: true });
F.addRoda = (pos, vel) => addEnt('roda', pos.x, pos.y, pos.z, tq.identity(), { vel, vida: 25 });
F.explosao = explosao; F.empurrar = empurrar;
F.remover = remEnt;
F.stats = () => ({ pronto: F.pronto, soltos: ents.size, debris: nDebris, estaticos: estaticos.size, lajes: lajes.size, cinematicos: cine.size, ragdolls: rags.size, quadras: quadras.size, ms: +F.ms.toFixed(3), memMB: J ? +((jolt.sGetTotalMemory() - jolt.sGetFreeMemory()) / 1048576).toFixed(1) : 0 });
F.lista = () => ents;

if (LIGADO) {
  const espera = setInterval(() => { if (G.started && G.scene && G.world) { clearInterval(espera); setTimeout(iniciar, 3000); } }, 500);
}
