// Battle Boys — NOVA YORK: bairro de prédios altos no LESTE do mapa (porte da ideia do projeto da Unity, Editor/OpenWorldSetup.NovaYork.cs).
// O "Generated NYC City" da Unity é Sketchfab Free Standard (ficou de fora); aqui a cidade é montada com os prédios CC BY 4.0
// que a Unity usava no centro + arranha-céus feitos por código (janelas que acendem à noite).
// Fica num platô (melhorias/plato.js) em x 1310..1570, z -420..-160: grade 4×4 de quarteirões de 50 m, ruas de 15 m com calçada,
// postes, um parquinho e a avenida que liga à rua da borda leste da cidade (desvia das mansões).
// Prédios (Sketchfab, CC BY 4.0): "Realistic chicago buildings", "Modern Apartment Complex, 505 West 19 Street", "Modern NYC Dwellings",
// "Low Poly classical New York City homes", "Detailed Old NYC Building" (99.Miles); "Realistic Tiling Apartment Building low-poly"
// (kyantoran); "Brooklyn Street Row/Twin Buildings Low Poly" (B0rn2D13); "Brick Shop Building / Lowpoly" e "Old Building Pack /
// Lowpoly" (Fridqeir). Arquivos em assets/unity/novayork/ (~3,5 MB), baixados só com a câmera a menos de 1,2 km e nunca no modo leve.
// Console: G.novaYork.ir() • G.novaYork.topo() (em cima do prédio mais alto) • G.novaYork.marcar()
import { G, THREE, ASSETS, loadGLTF, makeLabel } from '../engine.js';
import { addCollider } from '../world.js';
import { Kit, mat, TEX, matChao, placa, fita, leve, quandoIniciar, porDistancia, avisarMontado, irPara, juntarModelo, semente, tex } from './kitlugares.js';
import { criarPlato, alturaComPlatos } from './plato.js';
import { onFrame } from './fx.js';

const URL = '/jogo/assets/unity/novayork/';
const R = { x0: 1310, x1: 1570, z0: -420, z1: -160 };
const RUA = 15, QUAD = 50, PASSO = QUAD + RUA;           // 15 + 4×50 + 3×15 = 260
const qx = i => R.x0 + RUA + i * PASSO, qz = j => R.z0 + RUA + j * PASSO; // canto do quarteirão
const CX = (R.x0 + R.x1) / 2, CZ = (R.z0 + R.z1) / 2;
let plato = null, Y = 0, raiz = null, pedindo = false, montado = false, janelaMat = [], lampMat = null, maisAlto = null;

// arquivo: altura desejada (0 = do arquivo), quantos quarteirões de largura (1 ou 2), giro
const PREDIOS = {
  chicago: { alt: 0, larg: 2 }, nychomes: { alt: 0, larg: 2 }, nycdwell: { alt: 0, larg: 2 }, apt505: { alt: 40, larg: 2 },
  oldnyc: { alt: 0, larg: 1 }, kyan: { alt: 0 }, brooklyntwin: { alt: 0 }, brooklynrow: { alt: 0 }, brickshop: { alt: 0 }, oldpack: { alt: 0 },
};
// mapa dos quarteirões [linha j][coluna i]: nome do prédio | 'torre' | 'parque' | 'pequenos:a,b' | null (ocupado pelo vizinho)
const MAPA = [
  ['chicago', null, 'oldnyc', 'torre'],
  ['torre', 'parque', 'torre', 'pequenos:kyan,brooklyntwin,kyan'],
  ['nychomes', null, 'torre', 'pequenos:brooklynrow,brickshop,oldpack'],
  ['nycdwell', null, 'apt505', null],
];

// ---------------------------------------------------------------- materiais desenhados
function fachadaTex(base, vidro, aceso) {
  return tex(256, 256, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const X = c * 64 + 9, Yy = r * 64 + 12;
      if (aceso) { x.fillStyle = Math.random() < 0.38 ? `rgb(255,${200 + Math.random() * 40 | 0},${120 + Math.random() * 60 | 0})` : '#000'; x.fillRect(X, Yy, 46, 40); continue; }
      const g = x.createLinearGradient(X, Yy, X + 46, Yy + 40); g.addColorStop(0, vidro); g.addColorStop(0.55, '#9fb6c8'); g.addColorStop(1, vidro); x.fillStyle = g; x.fillRect(X, Yy, 46, 40);
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X + 22, Yy, 2, 40);
    }
    if (!aceso) for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; x.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  });
}
function matTorre(base, vidro) {
  const m = mat({ map: fachadaTex(base, vidro, false), emissiveMap: fachadaTex('#000', '#000', true), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.45, metalness: 0.25 }, 12);
  janelaMat.push(m); return m;
}

// ---------------------------------------------------------------- base: platô, ruas, calçadas, postes, parque, torres (leve: menos)
function montarBase() {
  plato = criarPlato(R, { cor: 0x6f6f72, corTalude: 0x7a6a50, nome: 'plato_nova_york', folga: 4 }); Y = plato.y;
  raiz = new THREE.Group(); raiz.name = 'nova_york'; G.scene.add(raiz);
  const chao = new Kit(), kit = new Kit(), rnd = semente(1971);
  const asfalto = matChao({ map: TEX.asfalto(), color: 0xa6a6aa, roughness: 0.92 }, 6);
  const calcada = mat({ map: TEX.concreto(), color: 0xc9c6bf, roughness: 0.9, tile: 3 });
  const grama = mat({ map: TEX.grao(), color: 0x5d8c3a, roughness: 1, tile: 4 });
  const faixa = new THREE.MeshBasicMaterial({ color: 0xf2f2e8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const ferro = mat({ color: 0x23272b, roughness: 0.5, metalness: 0.7 });
  lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffd9a0, emissiveIntensity: 0.1, roughness: 0.3 });
  // asfalto em toda a área + faixas tracejadas no meio das ruas
  { const g = new THREE.PlaneGeometry(R.x1 - R.x0, R.z1 - R.z0).rotateX(-Math.PI / 2), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + CX) / 6, (p.getZ(i) + CZ) / 6); chao.geo(g, asfalto, CX, Y + 0.03, CZ); }
  for (let k = 0; k <= 4; k++) {
    const sx = R.x0 + RUA / 2 + k * PASSO, sz = R.z0 + RUA / 2 + k * PASSO;
    for (let t = R.z0 + 2; t < R.z1 - 2; t += 6) kit.geo(new THREE.PlaneGeometry(0.18, 3).rotateX(-Math.PI / 2), faixa, sx, Y + 0.05, t + 1.5);
    for (let t = R.x0 + 2; t < R.x1 - 2; t += 6) kit.geo(new THREE.PlaneGeometry(3, 0.18).rotateX(-Math.PI / 2), faixa, t + 1.5, Y + 0.05, sz);
  }
  // calçadas (meio-fio de 18 cm) em cada quarteirão (ou par de quarteirões), postes nos cantos
  const lotes = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const v = MAPA[j][i]; if (v === null) continue;
    const larg = (PREDIOS[v]?.larg || 1), x0 = qx(i), z0 = qz(j), x1 = x0 + QUAD * larg + RUA * (larg - 1), z1 = z0 + QUAD;
    lotes.push({ v, x0, z0, x1, z1 });
    kit.caixa(x1 - x0, 0.18, z1 - z0, calcada, (x0 + x1) / 2, Y + 0.09, (z0 + z1) / 2);
    addCollider({ x0, x1, z0, z1, h: Y + 0.18, meu: true });
    for (const [px, pz, ry] of [[x0 + 1, z0 + 1, Math.PI / 4], [x1 - 1, z0 + 1, -Math.PI / 4], [x0 + 1, z1 - 1, Math.PI * 3 / 4], [x1 - 1, z1 - 1, -Math.PI * 3 / 4], [(x0 + x1) / 2, z0 + 1, 0], [(x0 + x1) / 2, z1 - 1, Math.PI]]) {
      kit.geo(new THREE.CylinderGeometry(0.08, 0.13, 7, 8), ferro, px, Y + 3.6, pz);
      const bx = px - Math.sin(ry) * 0.9, bz = pz - Math.cos(ry) * 0.9;
      kit.caixa(0.08, 0.08, 1.8, ferro, (px + bx) / 2, Y + 7, (pz + bz) / 2, ry);
      kit.caixa(0.5, 0.12, 0.3, lampMat, bx, Y + 6.92, bz, ry);
      addCollider({ x0: px - 0.15, x1: px + 0.15, z0: pz - 0.15, z1: pz + 0.15, h: Y + 7, meu: true });
    }
  }
  // parquinho: gramado, caminhos em X, árvores redondas e bancos
  for (const L of lotes.filter(l => l.v === 'parque')) {
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    kit.caixa(QUAD - 4, 0.1, QUAD - 4, grama, cx, Y + 0.23, cz);
    for (const a of [Math.PI / 4, -Math.PI / 4]) kit.caixa(3, 0.11, QUAD * 1.3, calcada, cx, Y + 0.24, cz, a);
    const folha = mat({ color: 0x3f7a2c, roughness: 0.9 }), tronco = mat({ color: 0x4a3626, roughness: 0.9 });
    for (let k = 0; k < 14; k++) { const x = L.x0 + 4 + rnd() * (QUAD - 8), z = L.z0 + 4 + rnd() * (QUAD - 8); if (Math.abs(Math.abs(x - cx) - Math.abs(z - cz)) < 3) continue; const h = 4 + rnd() * 3;
      kit.geo(new THREE.CylinderGeometry(0.18, 0.25, h, 6), tronco, x, Y + h / 2, z); kit.geo(new THREE.IcosahedronGeometry(2.2 + rnd(), 1), folha, x, Y + h + 1.2, z); addCollider({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, h: Y + h, meu: true }); }
    const p = placa('PRAÇA DA LIBERDADE', { bg: '#1f3d2a', fg: '#fff', w: 4, h: 0.7, dupla: true }); p.position.set(cx, Y + 2.4, L.z1 - 1.5); raiz.add(p);
  }
  // arranha-céus feitos por código: pódio + corpo + recuo + coroa (4 fachadas diferentes, janelas que acendem à noite)
  const fach = [matTorre('#6b7280', '#24405c'), matTorre('#b8ad98', '#2a3a4a'), matTorre('#3a3f47', '#1b3a52'), matTorre('#8c5a44', '#25384a')];
  const pedra = mat({ map: TEX.concreto(), color: 0xd8d2c6, roughness: 0.8, tile: 4 }), topo = mat({ color: 0x2c2f33, roughness: 0.6, metalness: 0.5 });
  const torres = lotes.filter(l => l.v === 'torre');
  if (leve()) torres.splice(2); // celular: 2 torres
  for (const L of torres) {
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2, f = fach[Math.floor(rnd() * fach.length)];
    const h1 = 9, H = 80 + rnd() * 110, w = 34 + rnd() * 8, d = 30 + rnd() * 10;
    kit.caixa(QUAD - 6, h1, QUAD - 6, pedra, cx, Y + h1 / 2, cz);
    kit.caixa(w, H, d, f, cx, Y + h1 + H / 2, cz);
    const H2 = H * (0.18 + rnd() * 0.2); kit.caixa(w * 0.7, H2, d * 0.7, f, cx, Y + h1 + H + H2 / 2, cz);
    kit.caixa(w * 0.4, 4, d * 0.4, topo, cx, Y + h1 + H + H2 + 2, cz);
    if (rnd() < 0.6) kit.geo(new THREE.CylinderGeometry(0.15, 0.4, 18, 6), topo, cx, Y + h1 + H + H2 + 13, cz); // antena
    addCollider({ x0: cx - (QUAD - 6) / 2, x1: cx + (QUAD - 6) / 2, z0: cz - (QUAD - 6) / 2, z1: cz + (QUAD - 6) / 2, h: Y + h1, meu: true });
    addCollider({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h: Y + h1 + H, meu: true });
    addCollider({ x0: cx - w * 0.35, x1: cx + w * 0.35, z0: cz - d * 0.35, z1: cz + d * 0.35, h: Y + h1 + H + H2, meu: true });
    const topoY = Y + h1 + H + H2 + 4; if (!maisAlto || topoY > maisAlto.y) maisAlto = { x: cx, z: cz, y: topoY };
  }
  // avenida até a cidade: sai do meio do lado oeste e chega numa rua da borda leste (z = -720 + 72k), longe das mansões
  const mans = G.mansoesLugares || [];
  const cands = []; for (let k = 2; k <= 10; k++) cands.push(-720 + 72 * k);
  const livre = z => !mans.some(l => Math.abs(l.z - z) < Math.max(l.w || 20, l.d || 20) * 0.6 + 12 && l.x > 740 && l.x < 1300);
  const zr = cands.filter(livre).sort((a, b) => Math.abs(a - CZ) - Math.abs(b - CZ))[0] ?? -288;
  const zm = R.z0 + RUA / 2 + 2 * PASSO; // rua do meio do bairro
  chao.geo(fita([[742, zr], [1180, zr], [1260, (zr + zm) / 2], [R.x0 + 1, zm]], 12, asfalto, { altura: alturaComPlatos, suavizar: 4, off: 0.09 }), asfalto);
  G.novaYork.avenida = { z: zr };
  const p = placa('NOVA YORK ⟶', { bg: '#0b5d2a', fg: '#fff', w: 4, h: 0.9, dupla: true }); p.position.set(752, 4.2, zr - 8); p.rotation.y = Math.PI / 2; raiz.add(p);
  kit.geo(new THREE.CylinderGeometry(0.1, 0.1, 4.2, 6), ferro, 752, 2.1, zr - 6); kit.geo(new THREE.CylinderGeometry(0.1, 0.1, 4.2, 6), ferro, 752, 2.1, zr - 10);
  for (const m of chao.build(raiz, false, true)) m.renderOrder = -1;
  kit.build(raiz, !leve(), true);
  const lbl = makeLabel('🗽 Nova York', '#ffffff', 'rgba(20,40,80,.8)', 3); lbl.position.set(CX, Y + 60, CZ); raiz.add(lbl);
  porDistancia(raiz, CX, CZ, 2600);
  avisarMontado(raiz);
  G.novaYork.lotes = lotes;
  console.log('[nova york] platô y =', Y.toFixed(1), '• avenida z =', zr);
}

// ---------------------------------------------------------------- prédios de modelo (preguiçoso)
const geom = {};
function preparar(f) {
  if (geom[f]) return geom[f];
  const g = ASSETS.gltf['ny_' + f]; if (!g) return null;
  const cena = g.scene; cena.updateMatrixWorld(true);
  const tudo = new THREE.Box3().setFromObject(cena), tSz = tudo.getSize(new THREE.Vector3()), area = tSz.x * tSz.z;
  // tira chão, rua e calçada que vêm junto no arquivo (como o RemoveGroundPieces da Unity)
  const fora = new Set(), b = new THREE.Box3(), s = new THREE.Vector3(), nm = o => { for (let q = o; q; q = q.parent) if (q.name) return q.name; return ''; };
  cena.traverse(o => { if (!o.isMesh) return; b.setFromObject(o); b.getSize(s);
    const chao = /road|sidewa|dirt|pathwa|ground|terrain|grass|floor_?plane/i.test(o.name) || (b.min.y - tudo.min.y < 2 && s.y < Math.max(1.2, tSz.y * 0.12) && s.x * s.z > area * 0.25);
    if (chao) fora.add(o); });
  const nomeOk = o => !fora.has(o);
  const nomesFora = new Set([...fora].map(nm)), nomesDentro = new Set(); cena.traverse(o => { if (o.isMesh && !fora.has(o)) nomesDentro.add(nm(o)); });
  const caixa = new THREE.Box3(); cena.traverse(o => { if (o.isMesh && nomeOk(o)) caixa.union(b.setFromObject(o)); });
  const sz = caixa.getSize(new THREE.Vector3()), giro = sz.z > sz.x * 1.15 ? Math.PI / 2 : 0; // fachada comprida ao longo de x
  const P = PREDIOS[f] || {};
  const larg = P.larg || 1, maxW = QUAD * larg + RUA * (larg - 1) - 4, maxD = QUAD - 4;
  const w = giro ? sz.z : sz.x, d = giro ? sz.x : sz.z;
  let k = P.alt ? P.alt / sz.y : 1; k = Math.min(k, maxW / w, maxD / d);
  const norm = new THREE.Matrix4().makeRotationY(giro).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-(caixa.min.x + caixa.max.x) / 2, -caixa.min.y, -(caixa.min.z + caixa.max.z) / 2));
  const pecas = juntarModelo(cena, norm, { test: n => nomesFora.has(n) && !nomesDentro.has(n) });
  const size = new THREE.Vector3(w * k, sz.y * k, d * k);
  return (geom[f] = { pecas, size });
}
function colocar(kit, f, x, z, ry = 0) {
  const P = preparar(f); if (!P) return null;
  for (const { geo, mat: m } of P.pecas) kit.geo(geo, m, x, Y + 0.18, z, ry);
  const gira = Math.abs(Math.sin(ry)) > 0.5, w = gira ? P.size.z : P.size.x, d = gira ? P.size.x : P.size.z;
  addCollider({ x0: x - w * 0.46, x1: x + w * 0.46, z0: z - d * 0.46, z1: z + d * 0.46, h: Y + 0.18 + P.size.y, meu: true });
  const topoY = Y + 0.18 + P.size.y; if (!maisAlto || topoY > maisAlto.y) maisAlto = { x, z, y: topoY };
  return P;
}
function carregar() {
  pedindo = true;
  const fila = Object.keys(PREDIOS); let i = 0;
  const prox = () => { if (i >= fila.length) { try { montarPredios(); } catch (e) { console.warn('[nova york]', e); } return; } const f = fila[i++]; loadGLTF('ny_' + f, URL + f + '.glb').catch(e => console.warn('[nova york]', f, e)).finally(() => setTimeout(prox, 60)); };
  prox();
}
function montarPredios() {
  if (montado) return; montado = true;
  const kit = new Kit(), g = new THREE.Group(); g.name = 'nova_york_predios';
  for (const L of G.novaYork.lotes) {
    const cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    if (PREDIOS[L.v]) colocar(kit, L.v, cx, cz, (L.z0 > CZ) ? Math.PI : 0);
    else if (L.v.startsWith('pequenos:')) {
      const lista = L.v.slice(9).split(','); let x = L.x0 + 2;
      for (const f of lista) { const P = preparar(f); if (!P) continue; const w = Math.min(P.size.x, (QUAD - 4) / lista.length); colocar(kit, f, x + w / 2, cz, 0); x += w + 1.5; }
    }
  }
  kit.build(g, !leve(), true); raiz.add(g); avisarMontado(raiz);
  console.log('[nova york] prédios montados');
}

// ---------------------------------------------------------------- liga tudo
G.novaYork = {
  ir: () => irPara(R.x0 + 6, R.z0 + RUA / 2 + 2 * PASSO, Math.PI / 2),
  topo: () => { if (!maisAlto) return; irPara(maisAlto.x, maisAlto.z); const P = G.player; P.pos.y = maisAlto.y + 0.5; },
  marcar: () => (G.waypoint = { x: R.x0, z: R.z0 + RUA / 2 + 2 * PASSO, name: 'Nova York' }),
  R, plato: () => plato,
};
quandoIniciar(montarBase, 6);
let tN = 0;
onFrame(dt => {
  if (!raiz || !G.camera) return;
  const c = G.camera.position, d = Math.hypot(c.x - CX, c.z - CZ);
  if (!pedindo && !leve() && d < 1200) carregar();
  if ((tN -= dt) > 0) return; tN = 1;
  const n = G.night || 0; for (const m of janelaMat) m.emissiveIntensity = n * 1.3; if (lampMat) lampMat.emissiveIntensity = 0.1 + n * 2.5;
});
