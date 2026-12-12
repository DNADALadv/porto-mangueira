// Battle Boys — KIT DOS LUGARES NOVOS (do projeto da Unity "OpenWorldGame"): ilhas, Bairro Novo Horizonte, Jardim Cerrado,
// praça, bombeiros, rodoviária, mato e bichos. Peças comuns para não repetir código em cada arquivo:
//  • Kit: junta tudo por material (uma malha por material = poucos desenhos);
//  • caixas com UV em metros (tijolo/pedra não esticam), texturas desenhadas em canvas (pequenas);
//  • fita de rua que acompanha o morro, chão que acompanha o terreno, placas com texto;
//  • reserva de quarteirão da cidade sem brigar com o posto e a oficina; teleporte; mostrar/esconder por distância.
import { G, THREE, mergeGeometries } from '../engine.js';
import { terrainH, HALF } from '../world.js';
import { onFrame } from './fx.js';

// celular / modo leve: só o que é jogável (sem enfeite pesado)
export const leve = () => !!(G.leve || G.celular);
// sorteio com semente (o mesmo lugar para todo mundo no online)
export function semente(s) { let r = (s >>> 0) || 1; return () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }

// ---------------------------------------------------------------- texturas desenhadas (pequenas, repetem)
export function tex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const pontos = (x, w, h, n, cor) => { for (let i = 0; i < n; i++) { x.fillStyle = cor(); x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
const CACHE = {};
export const TEX = {
  // tijolo baiano (cerâmico furado, laranja) com massa escorrida — casa "no tijolo" (cada textura = 2 m)
  tijolo: () => CACHE.tijolo ||= tex(256, 256, (x, w, h) => {
    x.fillStyle = '#b9b2a6'; x.fillRect(0, 0, w, h); // massa
    const bh = 256 / 10, bw = 256 / 7;
    for (let r = 0; r < 10; r++) for (let c = -1; c < 8; c++) {
      const v = Math.random() * 40 - 20, ox = (r % 2) * bw / 2;
      x.fillStyle = `rgb(${190 + v},${95 + v * 0.6},${55 + v * 0.4})`; x.fillRect(c * bw + ox + 2, r * bh + 2, bw - 4, bh - 4);
      x.fillStyle = 'rgba(70,30,15,.25)'; for (let k = 0; k < 3; k++) x.fillRect(c * bw + ox + 6 + k * (bw - 12) / 3, r * bh + bh * 0.35, (bw - 16) / 3 - 3, bh * 0.3); // furos
    }
    pontos(x, w, h, 900, () => `rgba(60,40,30,${Math.random() * 0.18})`);
    for (let i = 0; i < 14; i++) { x.fillStyle = 'rgba(200,195,185,.55)'; x.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 10, 10 + Math.random() * 20); } // massa escorrida
  }),
  // bloco de concreto / concreto aparente (colunas e vigas)
  concreto: () => CACHE.concreto ||= tex(128, 128, (x, w, h) => { x.fillStyle = '#9c9a94'; x.fillRect(0, 0, w, h); pontos(x, w, h, 1600, () => { const v = 110 + Math.random() * 80; return `rgba(${v},${v},${v - 6},.45)`; }); for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(60,55,50,.15)'; x.fillRect(0, Math.random() * h, w, 1 + Math.random() * 3); } }),
  // reboco claro (a cor vem do material / dos vértices)
  reboco: () => CACHE.reboco ||= tex(128, 128, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); pontos(x, w, h, 1500, () => { const v = 205 + Math.random() * 50; return `rgba(${v},${v},${v - 8},.4)`; }); const g = x.createLinearGradient(0, h * 0.8, 0, h); g.addColorStop(0, 'rgba(110,95,80,0)'); g.addColorStop(1, 'rgba(110,95,80,.3)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }),
  // pedra portuguesa em ondas (calçadão) — cada textura = 4 m
  pedraPortuguesa: () => CACHE.pp ||= tex(512, 512, (x, w, h) => {
    x.fillStyle = '#ece6d8'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#26221f';
    for (let i = -2; i < 6; i++) { x.beginPath(); for (let t = 0; t <= w; t += 8) x.lineTo(t, i * 128 + Math.sin(t / w * Math.PI * 2) * 34); for (let t = w; t >= 0; t -= 8) x.lineTo(t, i * 128 + 52 + Math.sin(t / w * Math.PI * 2) * 34); x.closePath(); x.fill(); }
    // juntas das pedrinhas
    x.strokeStyle = 'rgba(120,110,95,.35)'; x.lineWidth = 1; for (let i = 0; i < 1600; i++) { const px = Math.random() * w, py = Math.random() * h; x.strokeRect(px, py, 6 + Math.random() * 4, 6 + Math.random() * 4); }
  }),
  // tábuas de madeira (píer, bancos)
  madeira: () => CACHE.madeira ||= tex(128, 256, (x, w, h) => { for (let i = 0; i < 4; i++) { const v = 100 + Math.random() * 30; x.fillStyle = `rgb(${v + 35},${v + 5},${v - 25})`; x.fillRect(i * 32, 0, 32, h); x.fillStyle = 'rgba(25,15,8,.8)'; x.fillRect(i * 32, 0, 2, h); } pontos(x, w, h, 700, () => `rgba(50,30,15,${Math.random() * 0.25})`); }),
  // telha colonial
  telha: () => CACHE.telha ||= tex(128, 128, (x, w, h) => { x.fillStyle = '#9c4630'; x.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) { const v = Math.random() * 30 - 15; x.fillStyle = `rgb(${170 + v},${78 + v * 0.6},${52 + v * 0.4})`; x.beginPath(); x.ellipse(c * 32 + (r % 2) * 16 + 16, r * 16 + 8, 15, 9, 0, 0, Math.PI); x.fill(); } }),
  // telha de fibrocimento (ondulada, cinza)
  fibro: () => CACHE.fibro ||= tex(128, 128, (x, w, h) => { for (let i = 0; i < 16; i++) { const v = i % 2 ? 150 : 178; x.fillStyle = `rgb(${v},${v},${v - 4})`; x.fillRect(i * 8, 0, 8, h); } pontos(x, w, h, 500, () => `rgba(60,70,50,${Math.random() * 0.25})`); }),
  // areia / terra / grama seca (cor multiplicada pelo material)
  grao: () => CACHE.grao ||= tex(128, 128, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); pontos(x, w, h, 2600, () => { const v = 150 + Math.random() * 105; return `rgba(${v},${v},${v},.55)`; }); }),
  asfalto: () => CACHE.asfalto ||= tex(128, 128, (x, w, h) => { x.fillStyle = '#4a4a4c'; x.fillRect(0, 0, w, h); pontos(x, w, h, 2400, () => { const v = 40 + Math.random() * 70; return `rgba(${v},${v},${v},.6)`; }); }),
};
// material com tamanho do "ladrilho" em metros (o UV das caixas sai em metros / tile)
export function mat(opts = {}, tile = 1) { const { tile: _t, ...o } = opts; const m = new THREE.MeshStandardMaterial({ roughness: 0.9, ...o }); m.userData.tile = _t || tile; return m; }

// ---------------------------------------------------------------- caixa com UV em metros
export function caixa(w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  // faces: +x, -x, +y, -y, +z, -z (4 vértices cada)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
  return g;
}
// telhado de duas águas (cumeeira ao longo de z), UV em metros
export function prisma(w, d, h, tile = 2) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile); return g;
}

// ---------------------------------------------------------------- junta por material
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
export class Kit {
  constructor() { this.by = new Map(); this.n = 0; }
  // geometria qualquer na posição/giro dados (cor por vértice opcional, para materiais com vertexColors)
  geo(geo, m, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, cor = null, esc = null) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
    g.applyMatrix4(_m4.compose(_v.set(x, y, z), _q, esc ? _s.set(esc[0], esc[1], esc[2]) : _s.set(1, 1, 1)));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (m.vertexColors) {
      if (cor != null || !g.attributes.color) { const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(cor ?? 0xffffff); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    } else if (g.attributes.color) g.deleteAttribute('color');
    if (!this.by.has(m)) this.by.set(m, []); this.by.get(m).push(g); this.n++;
    return this;
  }
  caixa(w, h, d, m, x, y, z, ry = 0, cor = null) { return this.geo(caixa(w, h, d, m.userData.tile || 1), m, x, y, z, ry, 0, 0, cor); }
  // caixa entre duas alturas (alicerce, parede): base y0 até y1
  coluna(w, d, y0, y1, m, x, z, ry = 0, cor = null) { const h = Math.max(0.02, y1 - y0); return this.caixa(w, h, d, m, x, y0 + h / 2, z, ry, cor); }
  build(parent, sombra = true, receber = true) {
    const out = [];
    for (const [m, list] of this.by) { let geo = null; try { geo = mergeGeometries(list); } catch (e) { console.warn('[kit]', e); } if (!geo) continue; geo.computeBoundingSphere(); const me = new THREE.Mesh(geo, m); me.castShadow = sombra; me.receiveShadow = receber; parent.add(me); out.push(me); }
    this.by.clear(); return out;
  }
}

// ---------------------------------------------------------------- chão: fita de rua e placa que acompanham o terreno
export function fita(pontosXZ, largura, m, { altura = terrainH, off = 0.07, suavizar = 3, passo = 2 } = {}) {
  const pts = [];
  for (let i = 0; i < pontosXZ.length - 1; i++) { const [ax, az] = pontosXZ[i], [bx, bz] = pontosXZ[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / passo)); for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
  pts.push(pontosXZ[pontosXZ.length - 1]);
  const sm = suavizar ? pts.map((p, i) => { let sx = 0, sz = 0, c = 0; for (let j = Math.max(0, i - suavizar); j <= Math.min(pts.length - 1, i + suavizar); j++) { sx += pts[j][0]; sz += pts[j][1]; c++; } return [sx / c, sz / c]; }) : pts;
  sm[0] = pts[0]; sm[sm.length - 1] = pts[pts.length - 1];
  const pos = [], uv = [], idx = []; let acc = 0, W = largura / 2;
  for (let i = 0; i < sm.length; i++) {
    const [x, z] = sm[i], [nx, nz] = sm[Math.min(sm.length - 1, i + 1)], [px, pz] = sm[Math.max(0, i - 1)];
    let dx = nx - px, dz = nz - pz; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    if (i) acc += Math.hypot(x - sm[i - 1][0], z - sm[i - 1][1]);
    for (const s of [-1, 1]) { const vx = x + dz * W * s, vz = z - dx * W * s; pos.push(vx, altura(vx, vz) + off, vz); uv.push(s < 0 ? 0 : largura / (m.userData.tile || largura), acc / (m.userData.tile || largura)); }
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nr = g.attributes.normal; let baixo = 0; for (let i = 0; i < nr.count; i++) if (nr.getY(i) < 0) baixo++;
  if (baixo > nr.count / 2) { g.setIndex(idx.map((v, i) => i % 3 === 1 ? idx[i + 1] : i % 3 === 2 ? idx[i - 1] : v)); g.computeVertexNormals(); }
  return g;
}
// retângulo de chão que acompanha o terreno (pátio, calçada, gramado)
export function chao(x0, z0, x1, z1, seg, m, { altura = terrainH, off = 0.06 } = {}) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / seg)), Math.max(1, Math.round(d / seg))); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, t = m.userData.tile || 4;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (x0 + x1) / 2, z = p.getZ(i) + (z0 + z1) / 2; p.setXYZ(i, x, altura(x, z) + off, z); uv.setXY(i, x / t, z / t); }
  g.computeVertexNormals(); return g;
}
// material de chão por cima do terreno (sem piscar)
export function matChao(opts = {}, tile = 4) { return mat({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...opts }, tile); }

// placa com texto (plano), lados: 1 ou 2
export function placa(texto, { bg = '#0e3d5c', fg = '#ffffff', w = 4, h = 1, borda = true, dupla = false, brilho = 0.15, fonte = 900 } = {}) {
  const cw = 512, ch = Math.max(64, Math.round(512 * h / w));
  const t = tex(cw, ch, (x) => { x.fillStyle = bg; x.fillRect(0, 0, cw, ch); if (borda) { x.strokeStyle = fg; x.lineWidth = Math.max(4, ch * 0.06); x.strokeRect(ch * 0.06, ch * 0.06, cw - ch * 0.12, ch - ch * 0.12); }
    x.fillStyle = fg; let fs = ch * 0.56; x.font = `${fonte} ${fs}px "Segoe UI", Arial`; while (x.measureText(texto).width > cw * 0.88 && fs > 10) { fs -= 2; x.font = `${fonte} ${fs}px "Segoe UI", Arial`; }
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texto, cw / 2, ch / 2 + fs * 0.05); });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: brilho, roughness: 0.5, side: dupla ? THREE.DoubleSide : THREE.FrontSide });
  const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); me.userData.placa = true; return me;
}

// ---------------------------------------------------------------- modelo GLB → peças juntadas por material
// norm: matriz que leva o modelo para o lugar/escala; fora: RegExp de nomes que ficam de fora
export function juntarModelo(cena, norm, fora = null) {
  cena.updateMatrixWorld(true);
  const nome = o => { for (let p = o; p; p = p.parent) if (p.name) return p.name; return ''; };
  const grupos = new Map();
  cena.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    if (fora && fora.test(nome(o))) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const m = o.material; if (m.transparent && m.opacity > 0.9 && !m.alphaMap) m.transparent = false;
    if (!grupos.has(m)) grupos.set(m, []); grupos.get(m).push(g);
  });
  const out = [];
  for (const [m, geos] of grupos) { let geo = null; try { geo = geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch {} if (geo) { geo.computeBoundingSphere(); out.push({ geo, mat: m }); } }
  return out;
}
// caixa (mundo) das peças de um modelo, sem esqueleto
export function caixaModelo(cena, fora = null) {
  cena.updateMatrixWorld(true); const b = new THREE.Box3();
  cena.traverse(o => { if (!o.isMesh || !o.geometry) return; let p = o, nm = ''; for (; p; p = p.parent) if (p.name) { nm = p.name; break; } if (fora && fora.test(nm)) return; o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(bb.min.x)) b.union(bb); });
  return b;
}

// ---------------------------------------------------------------- começa depois do jogo começar (sem travar o carregamento)
export function quandoIniciar(fn, atraso = 3) {
  let t = atraso, feito = false;
  onFrame(dt => {
    if (feito || !G.started || !G.world || !G.scene || !G.player) return;
    if ((t -= dt) > 0) return; feito = true;
    try { fn(); } catch (e) { console.warn('[lugares]', e); }
  });
}
// mostra/esconde grupos pela distância da câmera (2x por segundo)
const VIS = [];
export function porDistancia(obj, x, z, dist) { VIS.push({ obj, x, z, dist }); }
let tVis = 0;
onFrame(dt => {
  if (!VIS.length || !G.camera || (tVis -= dt) > 0) return; tVis = 0.5;
  const c = G.camera.position;
  for (const v of VIS) { const on = !G.interior && Math.hypot(c.x - v.x, c.z - v.z) < v.dist; if (v.obj.visible !== on) v.obj.visible = on; }
});
// depois de montar: o resto do jogo passa a conhecer as malhas novas (corte por distância, sombras, shaders)
export function avisarMontado(root) {
  try { G.precompilar?.(root); } catch {}
  G.recompilar?.(); G.recoletarEstaticos?.(); G.recoletarLonge?.(); G.recoletarPropsSombra?.();
}

// ---------------------------------------------------------------- teleporte (para testar pelo console)
export function irPara(x, z, yaw) {
  const P = G.player; if (!P) return;
  const o = P.inCar || P, y = (G.alturaChao ? G.alturaChao(x, z, 9999) : terrainH(x, z));
  o.pos.set(x, y + (P.inCar ? 0.3 : 0.2), z); if (yaw != null) { if (P.inCar) P.inCar.yaw = yaw; else G.camYaw = yaw + Math.PI; }
  if (o.vy != null) o.vy = 0;
}

// ---------------------------------------------------------------- quarteirões da cidade (sem brigar com posto e oficina)
// recalcula as escolhas do posto e da oficina (mesma regra deles) para nunca pegar o mesmo quarteirão
function blocosDosOutros() {
  const W = G.world, sp = W.spawn || { x: 0, z: 0 }, cx = b => (b.x0 + b.x1) / 2, cz = b => (b.z0 + b.z1) / 2, d = b => Math.hypot(cx(b) - sp.x, cz(b) - sp.z);
  const out = new Set();
  const of = W.blocks.filter(b => b.type === 'parking' || b.type === 'park').map(b => ({ b, d: d(b) })).filter(o => o.d > 30).sort((a, b) => (a.b.type === 'parking' ? 0 : 900) + a.d - ((b.b.type === 'parking' ? 0 : 900) + b.d));
  if (of[0]) { out.add(of[0].b); const s = of.find(o => o.d > 500 && o.b.type === of[0].b.type); if (s) out.add(s.b); }
  const po = W.blocks.filter(b => b.type === 'parking').map(b => ({ b, d: d(b) })).filter(o => o.d > 140).sort((a, b) => a.d - b.d)[0]; if (po) out.add(po.b);
  const pl = G.posto?.lugar?.(); if (pl?.b) out.add(pl.b);
  for (const b of W.blocks) if (sp.x > b.x0 - 5 && sp.x < b.x1 + 5 && sp.z > b.z0 - 5 && sp.z < b.z1 + 5) out.add(b); // onde todo mundo nasce
  return out;
}
export function reservarQuarteirao(nome, filtro, nota) {
  const W = G.world; if (!W?.blocks?.length) return null;
  G.quarteiroesUsados ||= new Map();
  const usados = new Set(G.quarteiroesUsados.values()), outros = blocosDosOutros();
  const cand = W.blocks.filter(b => filtro(b) && !usados.has(b) && !outros.has(b)).sort((a, b) => nota(a) - nota(b));
  const b = cand[0]; if (!b) return null;
  G.quarteiroesUsados.set(nome, b); return b;
}
// tira as vagas e os carros estacionados de dentro de um quarteirão
export function liberarQuarteirao(b, folga = 1) {
  const W = G.world, dentro = p => p.x > b.x0 - folga && p.x < b.x1 + folga && p.z > b.z0 - folga && p.z < b.z1 + folga;
  if (W.parking) for (let i = W.parking.length - 1; i >= 0; i--) if (dentro(W.parking[i])) W.parking.splice(i, 1);
  for (const c of [...G.cars]) if (c.parkSpot && dentro(c.pos) && c !== G.player?.inCar) { try { c.remove(); } catch {} const i = G.cars.indexOf(c); if (i >= 0) G.cars.splice(i, 1); }
}
// tira bancos, arbustos e lixeiras (objetos de rua) de uma área (o mundo redesenha sozinho)
export function tirarObjetosDeRua(dentro) {
  const W = G.world; let n = 0;
  for (const p of Object.values(W.pools || {})) { const L = p?.list; if (!L) continue; for (let i = L.length - 1; i >= 0; i--) if (dentro(L[i].x, L[i].z)) { L[i].broken = true; /* sai também da lista de batida */ L.splice(i, 1); n++; } }
  W.dirty = true; return n;
}
// lado da rua mais perto do centro de um quarteirão (frente do prédio): devolve normal {nx, nz} para fora
export function frenteParaRua(b, alvo) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  if (alvo) { const dx = alvo.x - cx, dz = alvo.z - cz; return Math.abs(dx) > Math.abs(dz) ? { nx: Math.sign(dx), nz: 0 } : { nx: 0, nz: Math.sign(dz) }; }
  return Math.abs(cx) > Math.abs(cz) ? { nx: -Math.sign(cx), nz: 0 } : { nx: 0, nz: -Math.sign(cz) || 1 };
}
export const dentroDaCidade = (x, z) => Math.abs(x) < HALF + 10 && z > -HALF - 10 && z < HALF + 16;
