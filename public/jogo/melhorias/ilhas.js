// Battle Boys — ILHAS NO MAR (do projeto da Unity: Editor/OpenWorldSetup.Ilhas.cs). Ao sul da praia, dentro do canal de água:
//  • ILHA DAS MANSÕES (-420, HALF+330): 4 mansões viradas para o mar, rua em anel, heliponto no meio;
//  • ILHA DO FAROL (390, HALF+470): farol listrado de 24 m com FACHO DE LUZ GIRANDO à noite, casa do faroleiro, pedras;
//  • VILA DOS PESCADORES (-30, HALF+560): casinhas coloridas, capela e pracinha (com pombos), peixaria, canoas, redes
//    e PÍER flutuante com uma lancha para voltar.
// Chega-se de lancha/jet-ski (o barco encalha na praia da ilha e para), de helicóptero ou nadando.
// O chão da ilha é feito de "plataformas" (o mesmo esquema do píer: G.world.platforms) em degraus de 30 cm que seguem a praia;
// a malha desenhada é uma só por ilha (cor por vértice). Mansões de verdade (GLB, CC BY) só no PC; no celular, casas feitas por código.
// Console: G.ilhas.ir('mansoes' | 'farol' | 'pescadores') • G.ilhas.lista
import { G, THREE, loadGLTF, ASSETS, makeLabel, mergeGeometries } from '../engine.js';
import { HALF, addCollider, WATER_Y } from '../world.js';
import { Boat } from '../boat.js';
import { onFrame } from './fx.js';
import { Kit, mat, TEX, caixa, prisma, placa, semente, leve, quandoIniciar, porDistancia, avisarMontado, irPara } from './kitlugares.js';

export const ILHAS = [
  { id: 'mansoes', nome: 'Ilha das Mansões', x: -420, z: HALF + 330, R: 85, h: 2.4, seed: 1.3, cais: -Math.PI / 2 },
  { id: 'farol', nome: 'Ilha do Farol', x: 390, z: HALF + 470, R: 44, h: 2.2, seed: 4.1, cais: -Math.PI / 2 - 0.5 },
  { id: 'pescadores', nome: 'Vila dos Pescadores', x: -30, z: HALF + 560, R: 72, h: 1.8, seed: 7.7, cais: -Math.PI / 2 },
];
const F0 = 0.62, F1 = 0.86;
const ss = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// raio da linha d'água num ângulo (contorno levemente irregular)
export const raioIlha = (I, a) => I.R * (1 + 0.035 * Math.sin(3 * a + I.seed) + 0.02 * Math.sin(7 * a + I.seed * 2.3));
// altura pela fração do raio (0 = centro, 1 = linha d'água)
function perfil(I, f) {
  if (f <= F0) return I.h;
  if (f <= F1) return I.h + (0.55 - I.h) * ss((f - F0) / (F1 - F0));
  if (f <= 1) return 0.55 + (-0.25 - 0.55) * (f - F1) / (1 - F1);
  return -0.25 + (-6.5 + 0.25) * ss((f - 1) / 0.4);
}
// altura desenhada num ponto do mundo
export function alturaIlha(I, x, z) { const dx = x - I.x, dz = z - I.z; return perfil(I, Math.hypot(dx, dz) / raioIlha(I, Math.atan2(dz, dx))); }
export function ilhaEm(x, z, folga = 0) { for (const I of ILHAS) { const dx = x - I.x, dz = z - I.z; if (Math.hypot(dx, dz) < raioIlha(I, Math.atan2(dz, dx)) + folga) return I; } return null; }
const pol = (I, a, r) => [I.x + Math.cos(a) * r, I.z + Math.sin(a) * r];

// ---------------------------------------------------------------- chão: malha + plataformas em degraus
function malhaIlha(I, root) {
  const segs = I.R > 60 ? 96 : 64, fr = [];
  for (let f = 0.12; f < F0; f += 0.12) fr.push(f); fr.push(F0);
  for (let f = F0 + 0.03; f < 1.0; f += 0.03) fr.push(f); fr.push(0.97, 1.0, 1.04, 1.1, 1.18, 1.28, 1.4);
  fr.sort((a, b) => a - b);
  const pos = [I.x, I.h, I.z], col = [], idx = [], rnd = semente(I.seed * 1000), c = new THREE.Color();
  const GRAMA = new THREE.Color(0x6f9a48), MATO = new THREE.Color(0x4f7a34), AREIA = new THREE.Color(0xe8d6aa), MOLHADA = new THREE.Color(0xb7a47c), FUNDO = new THREE.Color(0x7d8a6e);
  const cor = f => { if (f < F0 + 0.1) c.copy(GRAMA).lerp(MATO, rnd() * 0.5); else if (f < 0.84) c.copy(GRAMA).lerp(AREIA, ss((f - F0 - 0.1) / 0.12)); else if (f < 0.97) c.copy(AREIA).lerp(MOLHADA, ss((f - 0.86) / 0.11)); else c.copy(MOLHADA).lerp(FUNDO, ss((f - 0.97) / 0.3)); c.offsetHSL(0, 0, (rnd() - 0.5) * 0.04); return [c.r, c.g, c.b]; };
  col.push(...cor(0));
  for (const f of fr) for (let j = 0; j < segs; j++) { const a = j / segs * Math.PI * 2, r = f * raioIlha(I, a); pos.push(I.x + Math.cos(a) * r, perfil(I, f), I.z + Math.sin(a) * r); col.push(...cor(f)); }
  const V = (ring, j) => ring === 0 ? 0 : 1 + (ring - 1) * segs + ((j % segs) + segs) % segs;
  for (let j = 0; j < segs; j++) idx.push(0, V(1, j + 1), V(1, j));
  for (let i = 1; i < fr.length; i++) for (let j = 0; j < segs; j++) { const a = V(i, j), b = V(i, j + 1), cc = V(i + 1, j), d = V(i + 1, j + 1); idx.push(a, b, d, a, d, cc); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 3; uv[i * 2 + 1] = p.getZ(i) / 3; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // normais para cima (a ordem dos triângulos depende do sentido do anel)
  if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
  // [mundo] mesmo material do terreno do continente (grama/areia com textura de verdade, relevo fino): antes era um verde
  // chapado com pontinhos que destoava da praia em frente. Sem o terreno (falhou ao carregar), volta ao material simples.
  const tm = G.world?.terrain?.material;
  const m = new THREE.Mesh(g, tm?.vertexColors ? tm : new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.grao(), roughness: 1 }));
  m.receiveShadow = true; m.name = 'ilha_' + I.id; root.add(m);
}
// degraus andáveis: para cada altura, 3 retângulos (cruz + quadrado) dentro do círculo daquela altura
function plataformas(I) {
  const W = G.world; W.platforms ||= [];
  const nivs = [-0.1, 0.25, 0.55]; for (let h = 0.85; h < I.h - 0.05; h += 0.3) nivs.push(+h.toFixed(2)); nivs.push(I.h);
  const rMin = I.R * (1 - 0.055);
  for (const h of nivs) {
    let lo = 0, hi = 1.0; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (perfil(I, m) >= h) lo = m; else hi = m; } // maior fração com altura >= h
    const r = lo * rMin, A = 0.924 * r, B = 0.383 * r, C = 0.653 * r;
    for (const [hx, hz] of [[A, B], [B, A], [C, C]]) W.platforms.push({ x0: I.x - hx, x1: I.x + hx, z0: I.z - hz, z1: I.z + hz, h, ilha: I.id });
  }
}

// ---------------------------------------------------------------- materiais (uma vez)
let M = null;
function materiais() {
  if (M) return M;
  const vid = new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.15, metalness: 0.4, emissive: 0xffc070, emissiveIntensity: 0 });
  M = {
    reboco: mat({ vertexColors: true, map: TEX.reboco(), tile: 2 }),
    branco: mat({ color: 0xf2efe8, roughness: 0.6, tile: 2 }),
    telha: mat({ map: TEX.telha(), roughness: 0.8, tile: 2 }),
    madeira: mat({ map: TEX.madeira(), roughness: 0.85, tile: 2 }),
    escuro: mat({ color: 0x2a211a, roughness: 0.9 }),
    pedra: mat({ color: 0x8d877c, map: TEX.concreto(), roughness: 0.95, tile: 2 }),
    concreto: mat({ map: TEX.concreto(), color: 0xd8d4cc, roughness: 0.9, tile: 3 }),
    asfalto: mat({ map: TEX.asfalto(), roughness: 0.95, tile: 4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    piscina: new THREE.MeshStandardMaterial({ color: 0x1fa6c9, roughness: 0.05, metalness: 0.1, emissive: 0x0a4a66, emissiveIntensity: 0.25 }),
    vidro: vid, verde: mat({ color: 0x3f6f2a, roughness: 0.9, flatShading: true }),
    vermelho: mat({ color: 0xb81f1a, roughness: 0.45 }), ferro: mat({ color: 0x1b1d20, roughness: 0.5, metalness: 0.7 }),
    corda: mat({ color: 0xd8c49a, roughness: 0.9 }),
  };
  M.vidro.userData.noite = true;
  return M;
}
// palmeira simples (tronco curvado + folhas) — instanciada
let PALM = null;
function palmeiraGeo() {
  if (PALM) return PALM;
  const tronco = [], folhas = [];
  for (let i = 0; i < 6; i++) { const g = new THREE.CylinderGeometry(0.16 - i * 0.012, 0.2 - i * 0.012, 1.4, 7); g.translate(Math.sin(i * 0.25) * 0.45, 0.7 + i * 1.35, 0); tronco.push(g); }
  const topo = new THREE.Vector3(Math.sin(1.25) * 0.45, 8.2, 0);
  for (let k = 0; k < 8; k++) {
    const g = new THREE.PlaneGeometry(0.9, 3.6, 1, 4); g.translate(0, 1.8, 0); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, -y * y * 0.09); } // folha caída
    g.rotateX(-Math.PI / 2 + 0.25); g.rotateY(k / 8 * Math.PI * 2); g.translate(topo.x, topo.y, topo.z); folhas.push(g);
  }
  const lt = TEX.folhaPalma ||= (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); x.clearRect(0, 0, 64, 256); x.strokeStyle = '#3d6b24'; x.lineWidth = 4; x.beginPath(); x.moveTo(32, 256); x.lineTo(32, 0); x.stroke(); for (let y = 8; y < 250; y += 7) { const L = 28 * Math.sin(y / 256 * Math.PI) + 4; x.strokeStyle = `rgb(${50 + Math.random() * 30},${100 + Math.random() * 40},${35})`; x.lineWidth = 3; x.beginPath(); x.moveTo(32, y); x.lineTo(32 - L, y + 10); x.moveTo(32, y); x.lineTo(32 + L, y + 10); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  PALM = {
    tronco: mergeLista(tronco), folhas: mergeLista(folhas),
    mTronco: new THREE.MeshStandardMaterial({ color: 0x8a7458, roughness: 1 }),
    mFolhas: new THREE.MeshStandardMaterial({ map: lt, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85 }),
  };
  return PALM;
}
// junta uma lista de geometrias numa só (passa pelo Kit para padronizar os atributos)
function mergeLista(l) { const k = new Kit(), m = new THREE.MeshBasicMaterial(), g = new THREE.Group(); for (const x of l) k.geo(x, m); const [me] = k.build(g); return me.geometry; }
const PALMEIRAS = []; // { x, y, z, r, s }

// casinha colorida com telhado de duas águas (frente virada para "face": ângulo em radianos)
function casinha(kit, cx, y, cz, w, d, h, cor, ry) {
  const cs = Math.cos(ry), sn = Math.sin(ry), L = (lx, lz) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs];
  kit.caixa(w, h + 1, d, M.reboco, cx, y - 1 + (h + 1) / 2, cz, ry, cor);
  kit.caixa(w + 0.06, 0.5, d + 0.06, M.pedra, cx, y + 0.25, cz, ry);
  kit.geo(prisma(w + 0.7, d + 0.7, h * 0.42), M.telha, cx, y + h, cz, ry + Math.PI / 2 * 0);
  const [px, pz] = L(w * 0.2, d / 2 + 0.03); kit.caixa(1, 2.1, 0.08, M.escuro, px, y + 1.05, pz, ry);
  const [jx, jz] = L(-w * 0.22, d / 2 + 0.03); kit.caixa(1.1, 1.0, 0.07, M.vidro, jx, y + 1.6, jz, ry);
  const [fx, fz] = L(-w * 0.22, d / 2 + 0.05); kit.caixa(1.3, 1.2, 0.04, M.branco, fx, y + 1.6, fz, ry);
  // colisão (caixa que cobre a casa girada)
  const hw = Math.abs(w / 2 * cs) + Math.abs(d / 2 * sn), hd = Math.abs(w / 2 * sn) + Math.abs(d / 2 * cs), k = Math.abs(Math.sin(2 * ry)) > 0.3 ? 0.78 : 1;
  addCollider({ x0: cx - hw * k, x1: cx + hw * k, z0: cz - hd * k, z1: cz + hd * k, h: y + h + 0.6 });
}
// píer flutuante (dá para subir nadando: 40 cm acima da água)
function cais(I, kit, comprimento = 36) {
  const a = I.cais, r0 = raioIlha(I, a) * 0.9, r1 = raioIlha(I, a) + comprimento, mid = (r0 + r1) / 2, L = r1 - r0, ry = Math.PI / 2 - a;
  const [cx, cz] = pol(I, a, mid), H = 0.42;
  kit.geo(caixa(3.2, 0.22, L, 2), M.madeira, cx, H - 0.11, cz, ry);
  for (let t = 0; t <= L; t += 4) for (const s of [-1.45, 1.45]) { const r = r0 + t, [x, z] = pol(I, a, r), ox = Math.cos(a + Math.PI / 2) * s, oz = Math.sin(a + Math.PI / 2) * s; kit.geo(new THREE.CylinderGeometry(0.12, 0.15, 4, 6), M.escuro, x + ox, H - 2.1, z + oz); }
  // corda dos dois lados
  for (const s of [-1.5, 1.5]) { const ox = Math.cos(a + Math.PI / 2) * s, oz = Math.sin(a + Math.PI / 2) * s; kit.geo(new THREE.CylinderGeometry(0.03, 0.03, L, 5).rotateX(Math.PI / 2), M.corda, cx + ox, H + 0.75, cz + oz, ry); }
  // plataforma (o píer é alinhado com x ou z? usa a caixa que o contém, estreita)
  const ex = Math.abs(Math.cos(a)) * L / 2 + 1.6, ez = Math.abs(Math.sin(a)) * L / 2 + 1.6;
  if (Math.abs(Math.cos(a)) < 0.25 || Math.abs(Math.sin(a)) < 0.25) G.world.platforms.push({ x0: cx - ex, x1: cx + ex, z0: cz - ez, z1: cz + ez, h: H, ilha: I.id });
  else for (let t = 0; t < L; t += 3) { const [x, z] = pol(I, a, r0 + t + 1.5); G.world.platforms.push({ x0: x - 1.8, x1: x + 1.8, z0: z - 1.8, z1: z + 1.8, h: H, ilha: I.id }); }
  return { ponta: pol(I, a, r1 - 3), a };
}
function palmeiras(I, n, f0 = 0.68, f1 = 0.84, livre = () => true) {
  const rnd = semente(I.seed * 777);
  for (let k = 0, tent = 0; k < n && tent < n * 12; tent++) {
    const a = rnd() * Math.PI * 2, f = f0 + rnd() * (f1 - f0), [x, z] = pol(I, a, f * raioIlha(I, a));
    if (!livre(x, z) || Math.abs(a - I.cais) < 0.15) continue;
    PALMEIRAS.push({ x, y: alturaIlha(I, x, z) - 0.1, z, r: rnd() * 6.28, s: 0.8 + rnd() * 0.45 }); k++;
  }
}

// ---------------------------------------------------------------- ILHA DAS MANSÕES
const MANSOES = ['mansao1', 'mansao4', 'mansao5', 'mansao2'], ESC_MANSAO = { mansao1: 1, mansao2: 1, mansao4: 1, mansao5: 1 };
function ilhaMansoes(I, root, kit) {
  const h = I.h;
  // praça redonda com heliponto, rua em anel
  kit.geo(new THREE.CylinderGeometry(13, 13, 0.12, 40), M.concreto, I.x, h + 0.04, I.z);
  const H = new THREE.Mesh(new THREE.CircleGeometry(7, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: helipontoTex(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3 }));
  H.position.set(I.x, h + 0.11, I.z); H.receiveShadow = true; root.add(H);
  const anel = new THREE.RingGeometry(16, 22, 64, 1).rotateX(-Math.PI / 2), uv = anel.attributes.uv, p = anel.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4);
  kit.geo(anel, M.asfalto, I.x, h + 0.05, I.z);
  (G.world.helipads ||= []).push({ x: I.x, z: I.z, y: h + 0.1, name: I.nome });
  // lotes das mansões
  I.lotes = [20, 110, 200, 290].map((g, i) => { const a = g * Math.PI / 180; const [x, z] = pol(I, a, 37); return { nome: MANSOES[i], x, z, a, yaw: Math.atan2(Math.cos(a), Math.sin(a)) }; });
  for (const L of I.lotes) {
    // gramado e piscina entre a casa e o mar
    const [px, pz] = pol(I, L.a, 51); kit.caixa(9, 0.5, 4.5, M.pedra, px, h - 0.1, pz, L.yaw); kit.caixa(8.2, 0.1, 3.7, M.piscina, px, h + 0.12, pz, L.yaw);
    // calçada do anel até a casa
    const [cx, cz] = pol(I, L.a, 25); kit.caixa(3, 0.1, 6, M.concreto, cx, h + 0.06, cz, L.yaw);
    if (leve()) villaSimples(kit, L, h); // celular: casa feita por código
  }
  const sinal = placa('ILHA DAS MANSÕES', { bg: '#10324a', fg: '#ffffff', w: 5, h: 1.1, dupla: true });
  const [sx, sz] = pol(I, I.cais, 27); sinal.position.set(sx, h + 2.6, sz); sinal.rotation.y = Math.atan2(Math.cos(I.cais), Math.sin(I.cais)); root.add(sinal);
  kit.caixa(0.14, 2.6, 0.14, M.ferro, sx, h + 1.3, sz);
  palmeiras(I, 34, 0.66, 0.84, (x, z) => !I.lotes.some(L => Math.hypot(x - L.x, z - L.z) < 17));
}
function villaSimples(kit, L, h) {
  const cs = Math.cos(L.yaw), sn = Math.sin(L.yaw), P = (lx, lz) => [L.x + lx * cs + lz * sn, L.z - lx * sn + lz * cs];
  kit.caixa(18, 3.4, 12, M.branco, L.x, h + 1.7, L.z, L.yaw);
  const [ux, uz] = P(-3, -1); kit.caixa(11, 3.2, 9, M.branco, ux, h + 5, uz, L.yaw);
  kit.caixa(18.6, 0.3, 12.6, M.concreto, L.x, h + 3.5, L.z, L.yaw);
  const [vx, vz] = P(0, 6.02); kit.caixa(15, 2.4, 0.08, M.vidro, vx, h + 1.6, vz, L.yaw);
  const [wx, wz] = P(-3, 3.52); kit.caixa(9, 2.2, 0.08, M.vidro, wx, h + 5, wz, L.yaw);
  addCollider({ x0: L.x - 7, x1: L.x + 7, z0: L.z - 7, z1: L.z + 7, h: h + 6.6 });
}
let HELI_TEX = null;
function helipontoTex() { return HELI_TEX ||= (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#3b3e42'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#ffd60a'; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke(); x.fillStyle = '#ffffff'; x.font = '900 150px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 128, 136); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(); }
// mansões de verdade (GLB, CC BY) — só no PC; reaproveita o que o mansoes.js já carregou
function prepararMansao(nome) {
  const sc = ASSETS.gltf['man_' + nome].scene; sc.updateMatrixWorld(true);
  const box = new THREE.Box3(); sc.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(b.min.x)) box.union(b); } });
  const c = box.getCenter(new THREE.Vector3()), s0 = box.getSize(new THREE.Vector3());
  const esc = Math.min(ESC_MANSAO[nome] || 1, 26 / Math.max(s0.x, s0.z));
  const norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const grupos = new Map();
  sc.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const m = o.material; if (m.transparent && m.opacity > 0.9 && !m.alphaMap) m.transparent = false;
    const lisa = !m.map && !m.transparent && !m.alphaMap && m.color && !(m.transmission > 0);
    if (lisa) { const n = g.attributes.position.count, cor = new Float32Array(n * 3); for (let i = 0; i < n; i++) cor.set([m.color.r, m.color.g, m.color.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(cor, 3)); }
    const k = lisa ? (m.metalness > 0.5 ? 'lisa_metal' : 'lisa') : m;
    if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(g);
  });
  const pecas = [];
  for (const k of ['lisa', 'lisa_metal']) if (grupos.has(k)) { const geos = grupos.get(k); grupos.delete(k); grupos.set(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k === 'lisa' ? 0.75 : 0.35, metalness: k === 'lisa' ? 0 : 0.8 }), geos); }
  for (const [m, geos] of grupos) { const geo = geos.length > 1 ? juntarComCor(geos) : geos[0]; if (geo) { geo.computeBoundingSphere(); pecas.push({ geo, mat: m }); } }
  return { pecas, size: s0.multiplyScalar(esc) };
}
function juntarComCor(geos) { try { return mergeGeometries(geos); } catch { return null; } }
async function mansoesReais(I, root) {
  if (leve()) return;
  const sub = new THREE.Group(); sub.name = 'ilha_mansoes_reais';
  for (const L of I.lotes) {
    let g = ASSETS.gltf['man_' + L.nome];
    if (!g) g = await loadGLTF('man_' + L.nome, '/jogo/assets/unity/mansoes/' + L.nome + '.glb');
    if (!g) { villaSimplesMalha(sub, L, I.h); continue; }
    let P; try { P = prepararMansao(L.nome); } catch (e) { console.warn('[ilhas] mansão', L.nome, e); villaSimplesMalha(sub, L, I.h); continue; }
    for (const pc of P.pecas) { const me = new THREE.Mesh(pc.geo, pc.mat); me.position.set(L.x, I.h - 0.05, L.z); me.rotation.y = L.yaw; const r = pc.geo.boundingSphere?.radius || 1; me.castShadow = r > 1.5; me.receiveShadow = true; sub.add(me); }
    const s = Math.min(P.size.x, P.size.z) * 0.45; addCollider({ x0: L.x - s, x1: L.x + s, z0: L.z - s, z1: L.z + s, h: I.h + P.size.y });
  }
  root.add(sub); avisarMontado(sub);
}
function villaSimplesMalha(parent, L, h) { const k = new Kit(); villaSimples(k, L, h); k.build(parent); }

// ---------------------------------------------------------------- ILHA DO FAROL
let FACHO = null;
function ilhaFarol(I, root, kit) {
  const h = I.h, x = I.x, z = I.z, TALL = 24;
  // base de pedra
  const rnd = semente(4242);
  for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, r = 4.5 + rnd() * 1.5, s = 1.4 + rnd() * 1.2; kit.geo(new THREE.DodecahedronGeometry(s, 0), M.pedra, x + Math.cos(a) * r, h + s * 0.3, z + Math.sin(a) * r, rnd() * 6, rnd(), rnd()); }
  kit.geo(new THREE.CylinderGeometry(4.2, 4.6, 1.2, 24), M.pedra, x, h + 0.6, z);
  // torre listrada (8 faixas afinando)
  for (let i = 0; i < 8; i++) { const y0 = 1.2 + i * TALL / 8, r0 = 3.0 - (i / 8) * 0.9, r1 = 3.0 - ((i + 1) / 8) * 0.9; kit.geo(new THREE.CylinderGeometry(r1, r0, TALL / 8, 24), i % 2 ? M.vermelho : M.branco, x, h + y0 + TALL / 16, z); }
  const topo = h + 1.2 + TALL;
  kit.geo(new THREE.CylinderGeometry(3.3, 3.3, 0.3, 24), M.ferro, x, topo + 0.15, z); // varanda
  kit.geo(new THREE.TorusGeometry(3.2, 0.05, 6, 32).rotateX(Math.PI / 2), M.ferro, x, topo + 1.2, z); // guarda-corpo
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; kit.geo(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 4), M.ferro, x + Math.cos(a) * 3.2, topo + 0.75, z + Math.sin(a) * 3.2); }
  kit.geo(new THREE.CylinderGeometry(1.7, 1.7, 0.4, 16), M.vermelho, x, topo + 0.5, z);
  kit.geo(new THREE.SphereGeometry(1.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.vermelho, x, topo + 3.3, z);
  kit.geo(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 5), M.ferro, x, topo + 5.6, z);
  // porta virada para o píer
  const ap = I.cais, [dx, dz] = pol(I, ap, 3.02); kit.caixa(1.2, 2.2, 0.2, M.escuro, dx, h + 2.3, dz, Math.PI / 2 - ap);
  addCollider({ x0: x - 3, x1: x + 3, z0: z - 3, z1: z + 3, h: topo + 0.3 }); // dá para pousar o helicóptero... não: varanda estreita
  // lanterna (acende à noite) e o facho que gira
  const lente = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.2, 16), new THREE.MeshStandardMaterial({ color: 0xfff4cc, emissive: 0xffe2a0, emissiveIntensity: 0.3, roughness: 0.1, transparent: true, opacity: 0.85 }));
  lente.position.set(x, topo + 1.8, z); root.add(lente);
  const giro = new THREE.Group(); giro.position.set(x, topo + 1.8, z); root.add(giro);
  const g = new THREE.ConeGeometry(11, 170, 18, 6, true); g.translate(0, -85, 0); g.rotateZ(Math.PI / 2);
  const p = g.attributes.position, cor = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const t = Math.min(1, p.getX(i) / 170), v = Math.pow(1 - t, 2.2); cor.set([v, v * 0.95, v * 0.8], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(cor, 3));
  const mB = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
  for (const s of [0, Math.PI]) { const b = new THREE.Mesh(g, mB); b.rotation.y = s; b.frustumCulled = false; b.userData.semLonge = true; giro.add(b); }
  giro.rotation.z = -0.04; // facho levemente para baixo (bate no mar longe)
  FACHO = { giro, mB, lente, y: topo };
  // casa do faroleiro e galpões
  casinha(kit, x + 13, h, z + 6, 8, 6, 3, 0xf4efe1, -Math.PI / 2);
  casinha(kit, x - 12, h, z + 9, 5, 4, 2.6, 0x7fb3e0, Math.PI / 2);
  casinha(kit, x - 4, h, z + 16, 5, 4, 2.6, 0xf2c94c, Math.PI);
  // pedras na beira
  for (let k = 0; k < 22; k++) { const a = rnd() * Math.PI * 2; if (Math.abs(a - I.cais) < 0.3) continue; const f = 0.86 + rnd() * 0.2, [px, pz] = pol(I, a, f * raioIlha(I, a)), s = 0.8 + rnd() * 2.2; kit.geo(new THREE.DodecahedronGeometry(s, 0), M.pedra, px, alturaIlha(I, px, pz) + s * 0.2, pz, rnd() * 6, rnd(), rnd()); }
  const sinal = placa('FAROL DA ILHA', { bg: '#7a1410', fg: '#ffffff', w: 3.6, h: 0.9, dupla: true });
  const [sx, sz] = pol(I, I.cais, 17); sinal.position.set(sx, h + 2.3, sz); sinal.rotation.y = Math.atan2(Math.cos(I.cais), Math.sin(I.cais)); root.add(sinal); kit.caixa(0.12, 2.3, 0.12, M.madeira, sx, h + 1.15, sz);
  palmeiras(I, 12, 0.66, 0.82, (px, pz) => Math.hypot(px - x, pz - z) > 20);
}

// ---------------------------------------------------------------- VILA DOS PESCADORES
const CORES = [0xf4efe1, 0xf2c94c, 0x7fb3e0, 0xe8a0b4, 0x9fd3a6, 0xf6a96b, 0xffffff, 0xd9c2f0, 0x5fc1c9];
function ilhaPescadores(I, root, kit) {
  const h = I.h, x = I.x, z = I.z, rnd = semente(777);
  // pracinha de pedra portuguesa
  const pp = new THREE.Mesh(new THREE.CircleGeometry(11, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: TEX.pedraPortuguesa(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
  { const uv = pp.geometry.attributes.uv, p = pp.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 4, p.getZ(i) / 4); }
  pp.position.set(x, h + 0.04, z); pp.receiveShadow = true; root.add(pp);
  // árvore no meio e bancos
  kit.geo(new THREE.CylinderGeometry(0.3, 0.45, 3.4, 8), M.madeira, x, h + 1.7, z);
  for (let j = 0; j < 4; j++) kit.geo(new THREE.IcosahedronGeometry(2.4, 0), M.verde, x + (rnd() - 0.5) * 2, h + 4.2 + j * 0.5, z + (rnd() - 0.5) * 2, rnd() * 6);
  addCollider({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4, h: h + 3, tree: true });
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.3, [bx, bz] = pol(I, a, 7); kit.caixa(2, 0.12, 0.5, M.madeira, bx, h + 0.5, bz, -a + Math.PI / 2); kit.caixa(1.8, 0.45, 0.3, M.pedra, bx, h + 0.22, bz, -a + Math.PI / 2); }
  (G.pontosPombos ||= []).push({ x, z, r: 8, y: h + 0.05, nome: I.nome });
  // capela ao sul da praça (de frente para a praça / para o norte)
  const cx = x, cz = z + 17;
  kit.caixa(7, 6, 11, M.reboco, cx, h - 0.5 + 3.25, cz, 0, 0xfbfaf5); kit.geo(prisma(7.8, 11.8, 3.2), M.telha, cx, h + 5.75, cz);
  kit.caixa(3, 10, 3, M.reboco, cx, h + 5, cz - 6, 0, 0xfbfaf5); kit.geo(new THREE.ConeGeometry(2.3, 3, 4).rotateY(Math.PI / 4), M.telha, cx, h + 11.5, cz - 6);
  kit.caixa(0.22, 1.8, 0.22, M.branco, cx, h + 13.8, cz - 6); kit.caixa(1, 0.22, 0.22, M.branco, cx, h + 14.1, cz - 6);
  kit.caixa(1.8, 3, 0.1, M.escuro, cx, h + 1.5, cz - 7.56); kit.caixa(2.2, 3.4, 0.06, new THREE.MeshStandardMaterial({ color: 0x2f5fa8 }), cx, h + 1.7, cz - 7.58);
  addCollider({ x0: cx - 3.5, x1: cx + 3.5, z0: cz - 5.5, z1: cz + 5.5, h: h + 5.8 }); addCollider({ x0: cx - 1.5, x1: cx + 1.5, z0: cz - 7.5, z1: cz - 4.5, h: h + 10 });
  // casinhas em dois anéis, viradas para a praça (o lado do píer fica livre)
  const casas = [];
  for (const [R, n] of [[22, 11], [36, 15]]) for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + (R > 30 ? 0.2 : 0);
    if (Math.abs(Math.atan2(Math.sin(a - I.cais), Math.cos(a - I.cais))) < 0.45) continue; // rua até o píer
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.42 && R < 30) continue; // capela
    const [hx, hz] = pol(I, a, R), w = 5.5 + rnd() * 2, d = 5 + rnd() * 1.5;
    if (casas.some(c => Math.hypot(c[0] - hx, c[1] - hz) < (w + c[2]) / 2 + 1.2)) continue;
    casas.push([hx, hz, w]);
    casinha(kit, hx, h, hz, w, d, 2.8 + rnd() * 0.6, CORES[(rnd() * CORES.length) | 0], Math.atan2(x - hx, z - hz));
  }
  // rua de terra batida da praça até o píer
  const [rx, rz] = pol(I, I.cais, 30); kit.caixa(4, 0.08, 40, mat({ color: 0xb59a72, map: TEX.grao(), roughness: 1, tile: 3, polygonOffset: true, polygonOffsetFactor: -2 }), rx, h + 0.03, rz, Math.PI / 2 - I.cais);
  // peixaria e barracas perto do píer
  const ap = I.cais + 0.45, [qx, qz] = pol(I, ap, 44);
  casinha(kit, qx, h, qz, 7, 5, 3, 0x5fc1c9, Math.atan2(x - qx, z - qz));
  const sinal = placa('PEIXARIA DA VILA', { bg: '#0b5d7a', fg: '#ffffff', w: 4, h: 0.8 });
  const fy = Math.atan2(x - qx, z - qz), [sx2, sz2] = [qx + Math.sin(fy) * 2.6, qz + Math.cos(fy) * 2.6]; sinal.position.set(sx2, h + 3.4, sz2); sinal.rotation.y = fy; root.add(sinal);
  for (let k = 0; k < 3; k++) { const [tx, tz] = pol(I, I.cais - 0.35 - k * 0.12, 42); kit.caixa(2, 0.9, 1, M.madeira, tx, h + 0.45, tz, rnd() * 3); kit.geo(new THREE.ConeGeometry(1.6, 0.6, 4, 1, true).rotateY(Math.PI / 4), k % 2 ? M.vermelho : mat({ color: 0xf2b705 }), tx, h + 2.4, tz); kit.caixa(0.06, 2.2, 0.06, M.ferro, tx, h + 1.2, tz); }
  // canoas na areia e redes secando
  for (let k = 0; k < 6; k++) { const a = I.cais + 0.7 + k * 0.35, f = 0.9, [cx2, cz2] = pol(I, a, f * raioIlha(I, a)); canoa(kit, cx2, alturaIlha(I, cx2, cz2) + 0.18, cz2, a + (rnd() - 0.5) * 0.5, k); }
  for (let k = 0; k < 2; k++) { const a = I.cais - 0.9 - k * 0.4, [nx, nz] = pol(I, a, raioIlha(I, a) * 0.8), ny = alturaIlha(I, nx, nz), ry = -a; for (const s of [-2, 2]) kit.caixa(0.1, 2, 0.1, M.madeira, nx + Math.cos(ry) * s, ny + 1, nz - Math.sin(ry) * s); kit.caixa(4, 1.4, 0.03, redeMat(), nx, ny + 1.2, nz, ry); }
  palmeiras(I, 26, 0.62, 0.84, (px, pz) => !casas.some(c => Math.hypot(c[0] - px, c[1] - pz) < c[2]) && Math.hypot(px - qx, pz - qz) > 7);
}
let REDE = null;
function redeMat() { return REDE ||= new THREE.MeshStandardMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#3f6e5c'; x.lineWidth = 2; for (let i = 0; i < 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 32, 64); x.moveTo(i + 32, 0); x.lineTo(i, 64); x.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 2); return t; })(), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1 }); }
function canoa(kit, x, y, z, a, k) {
  const g = new THREE.CylinderGeometry(0.5, 0.5, 5, 10, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI); // meia-cana
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = Math.abs(p.getX(i)) / 2.5; p.setZ(i, p.getZ(i) * (1 - t * t * 0.85)); }
  g.computeVertexNormals();
  kit.geo(g, [M.madeira, M.vermelho, M.branco][k % 3], x, y + 0.45, z, -a);
}

// ---------------------------------------------------------------- montagem
let raiz = null, lancha = null;
function montar() {
  materiais();
  raiz = new THREE.Group(); raiz.name = 'ilhas'; G.scene.add(raiz);
  for (const I of ILHAS) {
    const root = new THREE.Group(); root.name = 'ilha_' + I.id; raiz.add(root); I.root = root;
    const kit = new Kit();
    // [desempenho] o chão da ilha aparece de longe (1,5 km); casas, cais e enfeites só até 900 m (antes, do Centro da cidade,
    // as 3 ilhas inteiras eram desenhadas: ~45 desenhos e ~90 mil triângulos quase apagados pela névoa)
    const chao = new THREE.Group(); chao.name = 'ilha_chao_' + I.id; raiz.add(chao); porDistancia(chao, I.x, I.z, 1500);
    malhaIlha(I, chao); plataformas(I);
    const C = cais(I, kit); I.ponta = C.ponta;
    if (I.id === 'mansoes') ilhaMansoes(I, root, kit);
    else if (I.id === 'farol') ilhaFarol(I, root, kit);
    else ilhaPescadores(I, root, kit);
    kit.build(root);
    const lbl = makeLabel('🏝️ ' + I.nome, '#ffffff', 'rgba(10,60,90,.8)', 2.4); lbl.position.set(I.x, I.h + (I.id === 'farol' ? 36 : 22), I.z); root.add(lbl);
    porDistancia(root, I.x, I.z, 900);
  }
  // palmeiras de todas as ilhas: 2 desenhos
  if (PALMEIRAS.length) {
    const P = palmeiraGeo(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const [geo, m, sombra] of [[P.tronco, P.mTronco, true], [P.folhas, P.mFolhas, true]]) {
      const im = new THREE.InstancedMesh(geo, m, PALMEIRAS.length);
      PALMEIRAS.forEach((t, i) => { q.setFromAxisAngle(up, t.r); im.setMatrixAt(i, m4.compose(v.set(t.x, t.y, t.z), q, s.setScalar(t.s))); });
      im.castShadow = sombra && !leve(); im.receiveShadow = true; im.computeBoundingSphere(); raiz.add(im);
    }
    for (const t of PALMEIRAS) addCollider({ x0: t.x - 0.3, x1: t.x + 0.3, z0: t.z - 0.3, z1: t.z + 0.3, h: t.y + 6, tree: true });
  }
  // lancha no píer da vila (para voltar quem chegou de helicóptero ou nadando)
  try { const I = ILHAS[2], [px, pz] = I.ponta, a = I.cais, ox = Math.cos(a + Math.PI / 2) * 5, oz = Math.sin(a + Math.PI / 2) * 5; lancha = new Boat(px + ox, pz + oz, Math.atan2(Math.cos(a), Math.sin(a)), 0x1f5fd8); lancha.especial = true; G.cars.push(lancha); } catch (e) { console.warn('[ilhas] lancha', e); }
  // [mundo] chão exato da ilha (a malha desenhada), além dos degraus: sem cantos onde o jogador afundava na grama
  (G.world.alturaExtra ||= []).push((x, z) => {
    if (z < HALF + 150) return -Infinity;
    for (const I of ILHAS) { const dx = x - I.x, dz = z - I.z; if (Math.abs(dx) > I.R * 1.1 || Math.abs(dz) > I.R * 1.1) continue; const f = Math.hypot(dx, dz) / raioIlha(I, Math.atan2(dz, dx)); if (f <= 1) return perfil(I, f); }
    return -Infinity;
  });
  avisarMontado(raiz);
  mansoesReais(ILHAS[0], ILHAS[0].root).catch(e => console.warn('[ilhas] mansões', e));
  console.log('[ilhas] 3 ilhas montadas •', G.world.platforms.filter(p => p.ilha).length, 'plataformas •', PALMEIRAS.length, 'palmeiras');
}
quandoIniciar(montar, 6);

// ---------------------------------------------------------------- barcos não atravessam as ilhas (encalham na praia)
onFrame(dt => {
  if (!raiz) return;
  for (const c of G.cars) {
    if (!c.boat || c.wreck) continue;
    for (const I of ILHAS) {
      const dx = c.pos.x - I.x, dz = c.pos.z - I.z, d = Math.hypot(dx, dz); if (d > I.R * 1.2 + 10) continue;
      const Rb = raioIlha(I, Math.atan2(dz, dx)) * 0.99 + (c.radius || 3) * 0.3;
      if (d < Rb && d > 0.01) {
        c.pos.x = I.x + dx / d * Rb; c.pos.z = I.z + dz / d * Rb;
        const f = c.forward, ind = -(f.x * dx + f.z * dz) / d * Math.sign(c.speed || 1); // indo para dentro da ilha?
        if (ind > 0) { c.speed *= Math.max(0, 1 - dt * 6); if (Math.abs(c.speed) > 10 && G.player.inCar === c) G.shake = Math.max(G.shake || 0, 0.25); }
        c.pos.y = Math.max(c.pos.y, WATER_Y - 0.6);
      }
    }
  }
  // noite: janelas acesas, lanterna e facho do farol girando
  const n = G.night || 0;
  if (M?.vidro) M.vidro.emissiveIntensity = n * 0.9;
  if (FACHO) {
    const on = Math.max(0, Math.min(1, (n - 0.25) * 2.2));
    FACHO.mB.opacity = on * 0.33; FACHO.giro.visible = on > 0.01;
    FACHO.lente.material.emissiveIntensity = 0.3 + on * 3.2;
    FACHO.giro.rotation.y += dt * 0.7;
  }
});

// ---------------------------------------------------------------- console
G.ilhas = {
  lista: ILHAS.map(I => ({ id: I.id, nome: I.nome, x: I.x, z: I.z })),
  ir(id = 'pescadores') { const I = ILHAS.find(i => i.id === id) || ILHAS[2]; const [x, z] = pol(I, I.cais, raioIlha(I, I.cais) * 0.55); irPara(x, z, I.cais + Math.PI); },
  marcar(id = 'pescadores') { const I = ILHAS.find(i => i.id === id) || ILHAS[2]; G.waypoint = { x: I.x, z: I.z, name: I.nome }; },
  alturaIlha, ilhaEm,
};
