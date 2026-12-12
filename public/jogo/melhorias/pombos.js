// Battle Boys — POMBOS nas praças (do projeto da Unity). Bandos andando, bicando o chão e que SAEM VOANDO quando o jogador
// (ou um carro) chega perto; voltam planando depois de um tempo.
// Modelos (CC BY 4.0, Sketchfab): "Pigeon" — kenchoo (no chão: parado/andando/comendo) e "Animated pigeon" — xyina124 (voando),
// convertidos para assets/unity/pombos/. As poses da animação são "assadas" uma vez em morphs, e cada pombo escolhe a pose
// por instância (InstancedMesh + setMorphAt): o bando inteiro são ~5 desenhos, sem esqueleto rodando por pombo.
// Pontos de pombos: a praça do começo + G.pontosPombos (praça central, vila dos pescadores, pracinha do Novo Horizonte).
// Console: G.pombos.ir(i) • G.pombos.pontos • G.pombos.yawChao / yawVoo (acerta a frente do modelo)
import { G, THREE, loadGLTF, ASSETS, SkeletonUtils } from '../engine.js';
import { onFrame, floorAt } from './fx.js';
import { leve, quandoIniciar, irPara } from './kitlugares.js';

export const POMBOS = { yawChao: 0, yawVoo: -Math.PI / 2, alturaChao: 0.3, envergadura: 0.62, pronto: false };
G.pombos = POMBOS;
const MAXP = 64;

// ---------------------------------------------------------------- assa as poses da animação em morphs
function assar(g, tempos) {
  const cena = SkeletonUtils.clone(g.scene), mixer = new THREE.AnimationMixer(cena), clip = g.animations[0];
  if (clip) mixer.clipAction(clip).play();
  const malhas = []; cena.traverse(o => { if (o.isMesh && o.geometry?.attributes.position && !Array.isArray(o.material)) malhas.push(o); });
  const quadros = malhas.map(() => []), v = new THREE.Vector3();
  for (const t of tempos) {
    if (clip) mixer.setTime(Math.min(t, clip.duration - 0.001));
    cena.updateMatrixWorld(true);
    malhas.forEach((m, k) => { if (m.isSkinnedMesh) m.skeleton.update(); const n = m.geometry.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; } quadros[k].push(a); });
  }
  // caixa da 1ª pose (para centrar e escalar)
  const box = new THREE.Box3(); for (const q of quadros) { const a = q[0]; for (let i = 0; i < a.length; i += 3) box.expandByPoint(v.set(a[i], a[i + 1], a[i + 2])); }
  const out = malhas.map((m, k) => {
    const base = new THREE.BufferGeometry(); if (m.geometry.index) base.setIndex(m.geometry.index.clone());
    if (m.geometry.attributes.uv) base.setAttribute('uv', m.geometry.attributes.uv.clone());
    const P = [], N = [];
    for (const a of quadros[k]) { const tmp = new THREE.BufferGeometry(); tmp.setIndex(base.index); tmp.setAttribute('position', new THREE.BufferAttribute(a, 3)); tmp.computeVertexNormals(); P.push(tmp.attributes.position); N.push(tmp.attributes.normal); }
    base.setAttribute('position', P[0].clone()); base.setAttribute('normal', N[0].clone());
    base.morphAttributes.position = P.slice(1); base.morphAttributes.normal = N.slice(1); base.morphTargetsRelative = false;
    const mat = m.material.clone(); mat.side = THREE.DoubleSide; if (mat.map) mat.alphaTest = Math.max(mat.alphaTest || 0, 0.4); mat.transparent = false;
    return { geo: base, mat };
  });
  return { pecas: out, box, n: tempos.length };
}
// centra (x/z no meio, y no chão), escala e gira a frente para +Z
function ajustar(A, alvo, porAltura, yaw) {
  const c = A.box.getCenter(new THREE.Vector3()), s = A.box.getSize(new THREE.Vector3());
  const e = porAltura ? alvo / s.y : alvo / Math.max(s.x, s.z);
  const m = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeScale(e, e, e)).multiply(new THREE.Matrix4().makeTranslation(-c.x, porAltura ? -A.box.min.y : -c.y, -c.z));
  for (const p of A.pecas) { p.geo.applyMatrix4(m); for (const k of ['position', 'normal']) for (const at of p.geo.morphAttributes[k]) { if (k === 'position') at.applyMatrix4(m); else at.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m)); at.needsUpdate = true; } p.geo.computeBoundingSphere(); }
}

let CHAO = null, VOO = null; // { ims: [InstancedMesh], n }
const _dummy = { morphTargetInfluences: [] };
function criarIM(A) {
  return { n: A.n, ims: A.pecas.map(p => { const im = new THREE.InstancedMesh(p.geo, p.mat, MAXP);
    // [fix] o three cria a textura de morph com o tamanho de im.count na 1ª chamada: cria já com MAXP (com count 0 ficava vazia e quebrava)
    im.setMorphAt(0, { morphTargetInfluences: new Array(Math.max(1, A.n - 1)).fill(0) }); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.name = 'pombos'; G.scene.add(im); return im; }) };
}
async function carregar() {
  const g1 = ASSETS.gltf.pombo || await loadGLTF('pombo', '/jogo/assets/unity/pombos/pombo.glb');
  const g2 = ASSETS.gltf.pombo_voo || await loadGLTF('pombo_voo', '/jogo/assets/unity/pombos/pombo_voo.glb');
  if (!g1) { console.warn('[pombos] modelo não carregou'); return; }
  // chão: parado, andando (2 passos), bicando (cabeça em cima/embaixo) — o clipe tem Idle / Walk / Eating em sequência
  const d1 = g1.animations[0]?.duration || 7.46, A = assar(g1, [0.08, 0.36, 0.5, 0.75, 0.86].map(f => f * d1));
  ajustar(A, POMBOS.alturaChao, true, POMBOS.yawChao); CHAO = criarIM(A);
  if (g2) { const d2 = g2.animations[0]?.duration || 4, B = assar(g2, Array.from({ length: 8 }, (_, i) => i / 8 * d2)); ajustar(B, POMBOS.envergadura, false, POMBOS.yawVoo); VOO = criarIM(B); }
  POMBOS.pronto = true;
}

// ---------------------------------------------------------------- bandos
function pontos() {
  const W = G.world, L = [];
  if (W?.spawn) L.push({ x: W.spawn.x, z: W.spawn.z + 9, r: 9, nome: 'Praça do começo' });
  for (const p of G.pontosPombos || []) L.push(p);
  return L;
}
function novoBando(p) {
  const n = leve() ? 4 : 7 + ((Math.abs(p.x * 7 + p.z * 13) | 0) % 4), aves = [];
  for (let i = 0; i < n; i++) aves.push(posarNoChao({ st: 'chao' }, p));
  return { p, aves, ativo: false };
}
function lugarNoChao(p) {
  for (let k = 0; k < 8; k++) { const a = Math.random() * 6.283, r = (p.evita || 0) + Math.random() * (p.r - (p.evita || 0)); const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; return { x, z }; }
}
function posarNoChao(b, p) { const q = lugarNoChao(p); Object.assign(b, { st: 'chao', x: q.x, z: q.z, y: chao(p, q.x, q.z), yaw: Math.random() * 6.283, acao: 'parado', t: Math.random() * 2, fase: Math.random() * 10 }); return b; }
const chao = (p, x, z) => p.y != null ? p.y + 0.02 : floorAt(x, z, 50) + 0.02;
let BANDOS = [];

function ameacas() {
  const P = G.player, out = []; if (!P) return out;
  const pp = P.inCar ? P.inCar.pos : P.pos; out.push({ x: pp.x, z: pp.z, r: P.inCar ? 11 : (P.running || P.sprint ? 7 : 4.5) });
  for (const c of G.cars) if (c !== P.inCar && Math.abs(c.speed || 0) > 3) out.push({ x: c.pos.x, z: c.pos.z, r: 8 });
  for (const a of G.actors || []) if (a.alive !== false && a.kind !== 'pombo' && a.pos) out.push({ x: a.pos.x, z: a.pos.z, r: 3.5 });
  return out;
}
function voar(b, de) {
  const dx = b.x - de.x, dz = b.z - de.z, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx / d, dz / d) + (Math.random() - 0.5) * 1.2;
  Object.assign(b, { st: 'voo', t: 0, vx: Math.sin(a) * 4, vz: Math.cos(a) * 4, vy: 3.5 + Math.random() * 1.5, yaw: a, fase: Math.random() * 8 });
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function pose(set, idx, frame, x, y, z, yaw, inc = 0) {
  _e.set(inc, yaw, 0, 'YXZ'); _q.setFromEuler(_e); _m.compose(_v.set(x, y, z), _q, _s);
  const inf = _dummy.morphTargetInfluences; inf.length = set.n - 1; inf.fill(0); if (frame > 0) inf[frame - 1] = 1;
  for (const im of set.ims) { im.setMatrixAt(idx, _m); im.setMorphAt(idx, _dummy); }
}

let tempo = 0;
onFrame(dt => {
  if (!POMBOS.pronto || !G.camera) return;
  tempo += dt;
  // bandos novos (pontos que aparecem depois: ilhas, praça...)
  const P = pontos(); if (P.length !== BANDOS.length) { const old = new Map(BANDOS.map(b => [b.p.nome + b.p.x, b])); BANDOS = P.map(p => old.get(p.nome + p.x) || novoBando(p)); }
  const c = G.camera.position, perigo = ameacas();
  let nc = 0, nv = 0;
  for (const B of BANDOS) {
    const d = Math.hypot(c.x - B.p.x, c.z - B.p.z), on = d < 110 && !G.interior;
    if (!on) { if (B.ativo) { B.ativo = false; for (const b of B.aves) posarNoChao(b, B.p); } continue; }
    B.ativo = true;
    for (const b of B.aves) {
      if (b.st === 'chao') {
        // medo: alguém chegou perto → sai voando (e espanta os vizinhos)
        const m = perigo.find(a => Math.hypot(a.x - b.x, a.z - b.z) < a.r);
        if (m) { voar(b, m); for (const o of B.aves) if (o.st === 'chao' && Math.hypot(o.x - b.x, o.z - b.z) < 5 && Math.random() < 0.8) voar(o, m); }
        else {
          if ((b.t -= dt) <= 0) { const r = Math.random(); b.acao = r < 0.35 ? 'anda' : r < 0.75 ? 'bica' : 'parado'; b.t = 1 + Math.random() * 3; if (b.acao === 'anda') b.yaw += (Math.random() - 0.5) * 2; }
          if (b.acao === 'anda') {
            const nx = b.x + Math.sin(b.yaw) * 0.45 * dt, nz = b.z + Math.cos(b.yaw) * 0.45 * dt, dc = Math.hypot(nx - B.p.x, nz - B.p.z);
            if (dc > B.p.r || dc < (B.p.evita || 0)) b.yaw += Math.PI * 0.6; else { b.x = nx; b.z = nz; }
          }
        }
      }
      if (b.st === 'voo') {
        b.t += dt; b.vy = Math.max(1.2, b.vy - dt * 0.8); const sp = Math.min(9, Math.hypot(b.vx, b.vz) + dt * 3), a = b.yaw;
        b.vx = Math.sin(a) * sp; b.vz = Math.cos(a) * sp; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
        if (b.t > 5.5) { b.st = 'fora'; b.t = 15 + Math.random() * 25; }
      } else if (b.st === 'fora') {
        if ((b.t -= dt) <= 0) {
          // volta planando: começa alto e longe, desce até um lugar da praça
          const q = lugarNoChao(B.p), a = Math.random() * 6.283;
          Object.assign(b, { st: 'pouso', t: 0, x0: q.x + Math.sin(a) * 30, z0: q.z + Math.cos(a) * 30, y0: chao(B.p, q.x, q.z) + 16, x1: q.x, z1: q.z, y1: chao(B.p, q.x, q.z) });
          if (perigo.some(m => Math.hypot(m.x - q.x, m.z - q.z) < m.r + 4)) { b.st = 'fora'; b.t = 6; }
        }
      } else if (b.st === 'pouso') {
        b.t += dt / 4; const k = Math.min(1, b.t), e = 1 - (1 - k) * (1 - k);
        b.x = b.x0 + (b.x1 - b.x0) * e; b.z = b.z0 + (b.z1 - b.z0) * e; b.y = b.y0 + (b.y1 - b.y0) * (k * k * (3 - 2 * k)); b.yaw = Math.atan2(b.x1 - b.x0, b.z1 - b.z0);
        if (k >= 1) { b.st = 'chao'; b.y = b.y1; b.acao = 'parado'; b.t = 1; }
      }
      // desenho
      if (b.st === 'chao' && nc < MAXP) {
        const f = b.acao === 'anda' ? 1 + (((tempo + b.fase) * 5) | 0) % 2 : b.acao === 'bica' ? 3 + (((tempo + b.fase) * 3.5) | 0) % 2 : 0;
        pose(CHAO, nc++, f, b.x, b.y, b.z, b.yaw);
      } else if ((b.st === 'voo' || b.st === 'pouso') && nv < MAXP) {
        const set = VOO || CHAO, f = VOO ? (((tempo + b.fase) * 14) | 0) % VOO.n : 0;
        if (b.st === 'pouso' && b.t > 0.85 && !VOO) { pose(CHAO, nc++, 0, b.x, b.y, b.z, b.yaw); continue; }
        if (VOO) pose(VOO, nv++, b.st === 'pouso' && b.t > 0.6 ? f % 3 : f, b.x, b.y + 0.15, b.z, b.yaw, b.st === 'voo' ? -0.25 : 0.15);
        else pose(set, nc++, 0, b.x, b.y, b.z, b.yaw);
      }
    }
  }
  for (const [set, n] of [[CHAO, nc], [VOO, nv]]) if (set) for (const im of set.ims) { im.count = n; im.instanceMatrix.needsUpdate = true; if (im.morphTexture) im.morphTexture.needsUpdate = true; }
});

quandoIniciar(() => { carregar().catch(e => console.warn('[pombos]', e)); }, 6);
Object.defineProperty(POMBOS, 'pontos', { get: () => pontos().map(p => ({ nome: p.nome, x: Math.round(p.x), z: Math.round(p.z) })) });
POMBOS.ir = (i = 0) => { const p = pontos()[i]; if (p) irPara(p.x + p.r + 6, p.z); };
