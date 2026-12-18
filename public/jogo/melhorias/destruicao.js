// =====================================================================================
// DESTRUIÇÃO TIPO VOXEL (o equivalente no navegador do "Voxel Tools" do Godot)
//
//  • Muros de tijolo de verdade, tijolo por tijolo (InstancedMesh: 1 desenho por muro):
//      - muretas em volta dos estacionamentos;
//      - "obras" abandonadas (casinha de tijolo pela metade) em algumas praças.
//  • Explosão (foguete, granada, carro, barril) abre um buraco; tiro arranca tijolos; carro batendo derruba.
//  • Tijolo sem apoio embaixo cai junto (desmorona em cascata).
//  • Os tijolos soltos viram corpos Jolt (melhorias/fisica.js) quando ela está carregada;
//    sem ela (modo leve/celular) voam com uma física simples própria.
//  • A colisão do muro acompanha: muro derrubado deixa passar, muro baixo dá para pular.
//  • Cratera no chão em toda explosão perto do chão (borda de terra/asfalto levantado + torrões).
//  • Depois de 90 s sem dano e com o jogador longe (> 20 m) o muro se refaz (tijolos sobem fileira por fileira).
//
// API: G.destruicao.criarMuro(x, z, eixo 'x'|'z', comprimento, altura), .explosao(pos, raio), .ir() (vai até o muro
//      mais perto), .stats()
// =====================================================================================
import { G, THREE } from '../engine.js';
import { addCollider, removeCollider, collideCircle, isRoad, HALF } from '../world.js';
import { bus, onFrame, rnd, floorAt, FX } from './fx.js';

const BW = 0.5, BH = 0.25, BT = 0.24; // tijolo (comprimento, altura, espessura)
const SEG = 2;                       // largura de cada pedaço de colisão
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), ts = new THREE.Vector3(), tv = new THREE.Vector3(), tc = new THREE.Color();
const UPY = new THREE.Vector3(0, 1, 0), Q90 = new THREE.Quaternion().setFromAxisAngle(UPY, Math.PI / 2), Q0 = new THREE.Quaternion();
const CORES = ['#a4512f', '#b05a34', '#97482a', '#b8643c', '#8e4428', '#a95a3a', '#9c5030'];

// ------------------------------------------------------------------ material (tijolo com rejunte pintado na borda)
let GEO = null, MAT = null;
function material() {
  if (MAT) return;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#cfc8bc'; x.fillRect(0, 0, 128, 64);                // rejunte
  x.fillStyle = '#f2f2f2'; x.fillRect(4, 4, 120, 56);                 // tijolo (cor vem da instância)
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,220'},${Math.random() * 0.18})`; x.fillRect(4 + Math.random() * 118, 4 + Math.random() * 54, 2, 2); }
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(0,0,0,.18)'; x.beginPath(); x.arc(8 + Math.random() * 112, 8 + Math.random() * 48, 1 + Math.random() * 2, 0, 7); x.fill(); } // furinhos
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  GEO = new THREE.BoxGeometry(BW, BH, BT);
  MAT = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, metalness: 0 });
}

// ------------------------------------------------------------------ muros
const muros = new Set();
function criarMuro(x, z, eixo, len, alt, o = {}) {
  material();
  const g = o.chao ?? floorAt(x + (eixo === 'x' ? len / 2 : 0), z + (eixo === 'z' ? len / 2 : 0), 3);
  const rows = Math.max(1, Math.round(alt / BH)), cols = Math.max(1, Math.round(len / BW)); len = cols * BW;
  const bricks = [];
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? BW / 2 : 0;
    // fileira deslocada (amarração): meio tijolo na ponta
    const pos = []; if (off) pos.push([0, BW / 2]);
    for (let a = off; a + BW <= len + 1e-6; a += BW) pos.push([a, BW]);
    if (off) pos.push([len - BW / 2, BW / 2]);
    for (const [a, w] of pos) bricks.push({ r, a0: a, a1: a + w, w, vivo: true, cor: CORES[(r * 7 + Math.floor(a * 4)) % CORES.length], apoio: [], s: 1 });
  }
  // quem apoia quem (tijolos da fileira de baixo que encostam)
  const porFila = []; for (const b of bricks) (porFila[b.r] ||= []).push(b);
  for (const b of bricks) if (b.r > 0) for (const c of porFila[b.r - 1]) if (Math.min(b.a1, c.a1) - Math.max(b.a0, c.a0) > 0.05) b.apoio.push(c);
  const mesh = new THREE.InstancedMesh(GEO, MAT, bricks.length);
  mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'muro-tijolo';
  const M = { x, z, eixo, len, alt: rows * BH, rows, g, bricks, porFila, mesh, segs: [], dano: -1e9, t: 0, refaz: 0, casa: o.casa ?? null };
  bricks.forEach((b, i) => { b.i = i; mesh.setColorAt(i, tc.set(b.cor).multiplyScalar(rnd(0.88, 1.08))); });
  for (let s = 0; s * SEG < len - 1e-6; s++) M.segs.push({ a0: s * SEG, a1: Math.min(len, (s + 1) * SEG), col: null });
  pintar(M); M.mesh.computeBoundingSphere();
  colisoes(M);
  G.scene.add(mesh); muros.add(M);
  return M;
}
function centro(M, b, out) { // centro do tijolo no mundo
  const a = (b.a0 + b.a1) / 2, y = M.g + b.r * BH + BH / 2;
  return M.eixo === 'x' ? out.set(M.x + a, y, M.z) : out.set(M.x, y, M.z + a);
}
function pintar(M) {
  for (const b of M.bricks) {
    centro(M, b, tv); const k = b.vivo ? b.s : 0;
    ts.set(b.w / BW * k, k, k); tm.compose(tv, M.eixo === 'x' ? Q0 : Q90, ts); M.mesh.setMatrixAt(b.i, tm);
  }
  M.mesh.instanceMatrix.needsUpdate = true;
}
function colisoes(M) {
  for (const S of M.segs) {
    let baixos = 0, vivosBaixos = 0, topo = 0;
    for (const b of M.bricks) {
      const a = (b.a0 + b.a1) / 2; if (a < S.a0 || a >= S.a1) continue;
      if (b.r < 4) { baixos++; if (b.vivo) vivosBaixos++; }
      if (b.vivo) topo = Math.max(topo, b.r + 1);
    }
    const de_pe = baixos && vivosBaixos / baixos >= 0.5;
    const h = M.g + topo * BH;
    if (de_pe && !S.col) {
      const e = BT / 2 + 0.04;
      S.col = M.eixo === 'x' ? { x0: M.x + S.a0, x1: M.x + S.a1, z0: M.z - e, z1: M.z + e, h, destrutivel: true, muro: M }
        : { x0: M.x - e, x1: M.x + e, z0: M.z + S.a0, z1: M.z + S.a1, h, destrutivel: true, muro: M };
      addCollider(S.col);
    } else if (!de_pe && S.col) { removeCollider(S.col); S.col = null; }
    else if (S.col) S.col.h = h;
  }
}
function apagarMuro(M) {
  for (const S of M.segs) if (S.col) { removeCollider(S.col); S.col = null; }
  G.scene.remove(M.mesh); M.mesh.dispose(); muros.delete(M);
}

// ------------------------------------------------------------------ tijolos soltos
const voam = []; let VOO = null; // sem Jolt: física simples
function vooMesh() {
  if (VOO) return VOO; material();
  VOO = new THREE.InstancedMesh(GEO, MAT, 80); VOO.count = 0; VOO.castShadow = true; VOO.frustumCulled = false;
  VOO.instanceMatrix.setUsage(THREE.DynamicDrawUsage); VOO.setColorAt(0, tc.set('#a4512f')); G.scene.add(VOO); return VOO;
}
let soltosAgora = 0;
function soltar(M, b, vel) {
  b.vivo = false; soltosAgora++;
  const p = centro(M, b, new THREE.Vector3());
  const giro = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(vel.length() * 0.8 + 2);
  if (G.fisica?.pronto && soltosAgora < 45) {
    const e = G.fisica.addPedaco(p, new THREE.Vector3(M.eixo === 'x' ? b.w : BT, BH, M.eixo === 'x' ? BT : b.w).multiplyScalar(0.96), b.cor, vel, giro, rnd(10, 16));
    if (e) return;
  }
  if (soltosAgora > 90) return; // excesso num estouro só: some na poeira (barato)
  if (voam.length >= 80) voam.shift();
  voam.push({ p, v: vel.clone(), q: (M.eixo === 'x' ? Q0 : Q90).clone(), w: giro, w2: b.w, cor: b.cor, t: 0, chao: false });
}
// tijolo sem nada embaixo cai também (de baixo para cima)
function desaba(M) {
  for (let r = 1; r < M.rows; r++) for (const b of M.porFila[r]) if (b.vivo && !b.apoio.some(c => c.vivo)) soltar(M, b, new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.5, 0.5), rnd(-0.6, 0.6)));
}
function quebrou(M) { M.dano = G.t || 0; M.refaz = 0; desaba(M); colisoes(M); pintar(M); }

// ------------------------------------------------------------------ o que quebra
function explosao(pos, raio = 2.4) {
  for (const M of muros) {
    const cx = M.x + (M.eixo === 'x' ? M.len / 2 : 0), cz = M.z + (M.eixo === 'z' ? M.len / 2 : 0);
    if (Math.hypot(cx - pos.x, cz - pos.z) > M.len / 2 + raio + 1) continue;
    let n = 0;
    for (const b of M.bricks) {
      if (!b.vivo) continue; centro(M, b, tv);
      const d = tv.distanceTo(pos), rr = raio * rnd(0.85, 1.15); if (d > rr) continue;
      const k = 1 - d / rr, dir = tv.clone().sub(pos); dir.y = Math.max(dir.y, 0.2); dir.normalize();
      soltar(M, b, dir.multiplyScalar(5 + 16 * k).add(new THREE.Vector3(0, 2 + 4 * k, 0))); n++;
    }
    if (n) { quebrou(M); FX.smoke?.({ pos: pos.clone(), vel: new THREE.Vector3(0, 1.5, 0), color: 0x9a6a50, endColor: 0xb8a898, size: 1.5, endSize: 6, life: 3, alpha: 0.6, drag: 2 }); }
  }
}
function tiro(info) {
  const o = info.origin, d = info.dir || tv.copy(info.end).sub(o).normalize(), L = o.distanceTo(info.end) + 0.6;
  let melhor = null, mt = Infinity;
  for (const M of muros) {
    // plano do muro (meio da espessura)
    const t = M.eixo === 'x' ? (Math.abs(d.z) < 1e-4 ? -1 : (M.z - o.z) / d.z) : (Math.abs(d.x) < 1e-4 ? -1 : (M.x - o.x) / d.x);
    if (t < 0 || t > L || t > mt) continue;
    const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t, a = M.eixo === 'x' ? px - M.x : pz - M.z, r = Math.floor((py - M.g) / BH);
    if (a < 0 || a > M.len || r < 0 || r >= M.rows) continue;
    const b = M.porFila[r].find(q => q.vivo && a >= q.a0 && a <= q.a1); if (!b) continue;
    melhor = { M, b, p: new THREE.Vector3(px, py, pz) }; mt = t;
  }
  if (!melhor) return;
  const forte = /escopeta|shotgun|sniper|50|minigun/.test(info.weaponId || '');
  soltar(melhor.M, melhor.b, d.clone().multiplyScalar(forte ? 9 : 5).add(new THREE.Vector3(0, 1.5, 0)));
  if (forte) for (const b of melhor.M.porFila[melhor.b.r]) if (b.vivo && Math.abs((b.a0 + b.a1) / 2 - (melhor.b.a0 + melhor.b.a1) / 2) < 0.6) soltar(melhor.M, b, d.clone().multiplyScalar(6));
  FX.smoke?.({ pos: melhor.p, vel: d.clone().multiplyScalar(-1.5), color: 0xa86a4a, endColor: 0xc0a090, size: 0.3, endSize: 1.6, life: 1.2, alpha: 0.6, drag: 2.5 });
  quebrou(melhor.M);
}
function batida({ car, pos, strength }) {
  if (!car || !(strength > 5)) return;
  for (const M of muros) {
    const a = M.eixo === 'x' ? car.pos.x - M.x : car.pos.z - M.z, dist = Math.abs(M.eixo === 'x' ? car.pos.z - M.z : car.pos.x - M.x);
    if (a < -2 || a > M.len + 2 || dist > (car.T?.l || 4) / 2 + 1.2) continue;
    const ponto = M.eixo === 'x' ? new THREE.Vector3(M.x + Math.max(0, Math.min(M.len, a)), M.g + 0.6, M.z) : new THREE.Vector3(M.x, M.g + 0.6, M.z + Math.max(0, Math.min(M.len, a)));
    const raio = Math.min(2.2, 0.7 + strength * 0.07), fw = car.forward;
    let n = 0;
    for (const b of M.bricks) {
      if (!b.vivo) continue; centro(M, b, tv); const d = tv.distanceTo(ponto); if (d > raio) continue;
      soltar(M, b, fw.clone().multiplyScalar(strength * rnd(0.35, 0.7)).add(new THREE.Vector3(rnd(-1, 1), rnd(1, 3), rnd(-1, 1)))); n++;
    }
    if (n) { quebrou(M); FX.smoke?.({ pos: ponto, vel: new THREE.Vector3(0, 1, 0), color: 0x9a6a50, endColor: 0xb8a898, size: 1, endSize: 4, life: 2.2, alpha: 0.55, drag: 2 }); G.shake = Math.max(G.shake || 0, 0.3); }
  }
}
bus.on('blast', b => { if (!b.direto) explosao(b.pos, 2.4); cratera(b.pos); }); // [chefe] sem explosão dupla
bus.on('bulletImpact', info => { if (info?.origin && info.end && muros.size) tiro(info); });
bus.on('carImpact', batida);

// ------------------------------------------------------------------ crateras
const crateras = [];
function cratera(pos) {
  if (G.interior) return;
  const g = floorAt(pos.x, pos.z, pos.y + 1); if (pos.y - g > 2.5) return; // explosão no ar: sem cratera
  const terra = !(Math.abs(pos.x) <= HALF && Math.abs(pos.z) <= HALF && isRoad(pos.x, pos.z)) && !(Math.abs(pos.x) <= HALF && Math.abs(pos.z) <= HALF);
  const R = rnd(1.5, 2.1), SEGS = 28, RINGS = 5, vtx = [], col = [], idx = [];
  const c0 = new THREE.Color(terra ? 0x3a2a1c : 0x232323), c1 = new THREE.Color(terra ? 0x6b5038 : 0x4a4846);
  vtx.push(0, 0.04, 0); col.push(0.06, 0.05, 0.04); // centro queimado
  for (let k = 1; k <= RINGS; k++) {
    const t = k / RINGS, r = R * (0.35 + t * 1.05);
    const h = t < 0.45 ? 0.04 + (t / 0.45) * 0.34 : 0.38 * (1 - (t - 0.45) / 0.55) + 0.01; // borda levantada
    for (let s = 0; s < SEGS; s++) {
      const a = s / SEGS * Math.PI * 2, rr = r * (1 + Math.sin(a * 3 + R * 7) * 0.08 + rnd(-0.05, 0.05));
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      vtx.push(x, floorAt(pos.x + x, pos.z + z, g + 1) - g + h * rnd(0.75, 1.2), z);
      tc.copy(c0).lerp(c1, Math.min(1, t * 1.4)).multiplyScalar(rnd(0.85, 1.1)); col.push(tc.r, tc.g, tc.b);
    }
  }
  for (let s = 0; s < SEGS; s++) idx.push(0, 1 + (s + 1) % SEGS, 1 + s);
  for (let k = 0; k < RINGS - 1; k++) for (let s = 0; s < SEGS; s++) {
    const a = 1 + k * SEGS + s, b = 1 + k * SEGS + (s + 1) % SEGS, c = a + SEGS, d = b + SEGS;
    idx.push(a, b, d, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, CMAT || (CMAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  m.position.set(pos.x, g, pos.z); m.receiveShadow = true; G.scene.add(m);
  crateras.push({ m, t: 0 }); if (crateras.length > 12) tiraCratera(crateras.shift());
  // torrões de terra / pedaços de asfalto
  for (let i = 0; i < 7; i++) {
    const v = new THREE.Vector3(rnd(-6, 6), rnd(5, 11), rnd(-6, 6)), s = rnd(0.12, 0.3);
    const p = new THREE.Vector3(pos.x + rnd(-0.6, 0.6), g + 0.3, pos.z + rnd(-0.6, 0.6));
    if (G.fisica?.pronto) G.fisica.addPedaco(p, new THREE.Vector3(s, s * 0.7, s), terra ? '#5a4130' : '#2e2e2e', v, new THREE.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)), rnd(6, 10));
  }
}
let CMAT = null;
function tiraCratera(c) { G.scene.remove(c.m); c.m.geometry.dispose(); }

// ------------------------------------------------------------------ onde ficam os muros (perto do jogador)
function semente(a, b) { let s = (a * 2654435761 ^ b * 40503 ^ 0x5bd1e995) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function linhaLivre(x, z, eixo, len) {
  for (let a = 0; a <= len; a += 0.8) {
    const p = eixo === 'x' ? { x: x + a, z } : { x, z: z + a }, q = { ...p };
    if (collideCircle(q, 0.45, 0.5, true) || Math.abs(q.x - p.x) > 1e-3 || Math.abs(q.z - p.z) > 1e-3) return false;
  }
  return true;
}
const quadras = new Map(); // "bx,bz" -> [muros]
function montaQuadra(b) {
  const R = semente(b.bx + 3, b.bz + 5), lista = [], casa = b.bx + ',' + b.bz;
  const tenta = (x, z, eixo, len, alt) => { if (linhaLivre(x, z, eixo, len)) lista.push(criarMuro(x, z, eixo, len, alt, { casa })); };
  if (b.type === 'parking') {
    // mureta em dois lados do estacionamento, com portão no meio
    const L = (b.z1 - b.z0 - 9) / 2;
    tenta(b.x0 + 0.35, b.z0 + 1, 'z', L, 1.5); tenta(b.x0 + 0.35, b.z1 - 1 - L, 'z', L, 1.5);
    const Lx = (b.x1 - b.x0 - 9) / 2;
    tenta(b.x0 + 1, b.z1 - 0.35, 'x', Lx, 1.5); tenta(b.x1 - 1 - Lx, b.z1 - 0.35, 'x', Lx, 1.5);
  } else if (b.type === 'park' && R() < 0.45) {
    // obra abandonada: casinha de tijolo pela metade (fundo, dois lados e uma frente com porta)
    const W = 5 + Math.floor(R() * 3), D = 4 + Math.floor(R() * 2), H = 2 + Math.floor(R() * 3) * 0.25;
    const cx = (b.x0 + b.x1) / 2 + (R() - 0.5) * (b.x1 - b.x0 - W - 8), cz = (b.z0 + b.z1) / 2 + (R() - 0.5) * (b.z1 - b.z0 - D - 8);
    const x0 = Math.round((cx - W / 2) * 2) / 2, z0 = Math.round((cz - D / 2) * 2) / 2;
    if (linhaLivre(x0, z0, 'x', W) && linhaLivre(x0, z0 + D, 'x', W) && linhaLivre(x0, z0, 'z', D) && linhaLivre(x0 + W, z0, 'z', D)) {
      lista.push(criarMuro(x0, z0, 'x', W, H, { casa }));                         // fundo
      lista.push(criarMuro(x0, z0 + BT, 'z', D - BT, H - 0.5, { casa }));           // lado esquerdo (mais baixo: obra)
      lista.push(criarMuro(x0 + W - BT, z0 + BT, 'z', D - BT, H, { casa }));        // lado direito
      lista.push(criarMuro(x0, z0 + D, 'x', 1.5, H, { casa }));                     // frente (porta no meio)
      lista.push(criarMuro(x0 + W - 2, z0 + D, 'x', 2, 1.25, { casa }));
    }
  }
  quadras.set(casa, lista);
}
function sincQuadras(px, pz) {
  const W = G.world; if (!W?.blocks) return;
  let novos = 0;
  for (const b of W.blocks) {
    if (b.type !== 'parking' && b.type !== 'park') continue;
    const k = b.bx + ',' + b.bz, d = Math.hypot((b.x0 + b.x1) / 2 - px, (b.z0 + b.z1) / 2 - pz);
    if (d < 140 && !quadras.has(k) && novos < 1) { montaQuadra(b); novos++; }
    else if (d > 230 && quadras.has(k)) { for (const M of quadras.get(k)) apagarMuro(M); quadras.delete(k); }
  }
}

// ------------------------------------------------------------------ laço
let tQ = 0;
const _q2 = new THREE.Quaternion();
onFrame((dt) => {
  if (G.interior) return;
  soltosAgora = Math.max(0, soltosAgora - dt * 60);
  const P = G.player, pp = P.inCar ? P.inCar.pos : P.pos;
  if ((tQ -= dt) <= 0) { tQ = 0.5; sincQuadras(pp.x, pp.z); }
  // refaz muros: 90 s sem dano, jogador a mais de 20 m
  for (const M of muros) {
    if (M.dano < 0 || (G.t || 0) - M.dano < 90) continue;
    const cx = M.x + (M.eixo === 'x' ? M.len / 2 : 0), cz = M.z + (M.eixo === 'z' ? M.len / 2 : 0);
    if (!M.refaz && Math.hypot(cx - pp.x, cz - pp.z) < 20) continue;
    if (!M.refaz) { M.refaz = 0.001; for (const b of M.bricks) if (!b.vivo) { b.vivo = true; b.s = 0; b.volta = true; } }
    M.refaz += dt; let falta = false;
    for (const b of M.bricks) if (b.volta) { const t = Math.min(1, Math.max(0, (M.refaz - b.r * 0.12) / 0.35)); b.s = t * t * (3 - 2 * t); if (t < 1) falta = true; else b.volta = false; }
    pintar(M);
    if (!falta) { M.dano = -1e9; M.refaz = 0; colisoes(M); }
  }
  // tijolos voando sem Jolt
  if (voam.length || VOO?.count) {
    const V = vooMesh();
    for (let i = voam.length - 1; i >= 0; i--) {
      const f = voam[i]; f.t += dt;
      if (!f.chao) {
        f.v.y -= 19.6 * dt; f.p.addScaledVector(f.v, dt);
        const wl = f.w.length(); if (wl > 1e-3) { _q2.setFromAxisAngle(tv.copy(f.w).divideScalar(wl), wl * dt); f.q.premultiply(_q2); }
        const g = floorAt(f.p.x, f.p.z, f.p.y + 0.5) + BH / 2;
        if (f.p.y < g) { f.p.y = g; if (f.v.y < -3) { f.v.y *= -0.3; f.v.x *= 0.5; f.v.z *= 0.5; f.w.multiplyScalar(0.5); } else { f.chao = true; } }
      }
      if (f.t > 8) voam.splice(i, 1);
    }
    V.count = voam.length;
    voam.forEach((f, i) => { const k = f.t > 7 ? Math.max(0.01, 8 - f.t) : 1; ts.set(f.w2 / BW * k, k, k); tm.compose(f.p, f.q, ts); V.setMatrixAt(i, tm); V.setColorAt(i, tc.set(f.cor)); });
    V.instanceMatrix.needsUpdate = true; if (V.instanceColor) V.instanceColor.needsUpdate = true;
  }
  // crateras somem devagar (2 min)
  for (let i = crateras.length - 1; i >= 0; i--) { const c = crateras[i]; c.t += dt; if (c.t > 110) { c.m.position.y -= dt * 0.05; if (c.t > 125) { tiraCratera(c); crateras.splice(i, 1); } } }
});

G.destruicao = {
  criarMuro, explosao, muros,
  ir() { // teleporta o jogador para perto do muro mais próximo (teste)
    let best = null, bd = Infinity; const P = G.player.pos;
    for (const M of muros) { const d = Math.hypot(M.x - P.x, M.z - P.z); if (d < bd) { bd = d; best = M; } }
    if (!best) return null;
    const off = best.eixo === 'x' ? [best.len / 2, 6] : [6, best.len / 2];
    P.set(best.x + off[0], floorAt(best.x + off[0], best.z + off[1]), best.z + off[1]); return best;
  },
  stats: () => ({ muros: muros.size, tijolos: [...muros].reduce((n, M) => n + M.bricks.length, 0), quebrados: [...muros].reduce((n, M) => n + M.bricks.filter(b => !b.vivo).length, 0), voando: voam.length, crateras: crateras.length }),
};
