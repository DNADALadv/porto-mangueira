// Battle Boys — MANSÕES no morro leste (de frente para o mar, do lado oposto à favela) e CARCAÇAS de carro
// (ferro-velho no pé do morro oeste e algumas largadas na beira da cidade). Do projeto da Unity; Sketchfab, CC BY 4.0
// — créditos em assets/unity/LICENCAS.txt. Cada modelo tem as peças juntadas por material e vira InstancedMesh.
import { G, THREE, ASSETS, loadGLTF, mergeGeometries } from '../engine.js';
import { terrainH, addCollider, HALF } from '../world.js';
import { onFrame } from './fx.js';

const MODELOS = {
  mansao1: { pasta: 'mansoes', escala: 1 }, mansao2: { pasta: 'mansoes', escala: 1 }, mansao3: { pasta: 'mansoes', escala: 4 },
  mansao4: { pasta: 'mansoes', escala: 1 }, mansao5: { pasta: 'mansoes', escala: 1 }, mansao6: { pasta: 'mansoes', escala: 1.25 },
  wreck_black: { pasta: 'carcacas', len: 4.7 }, wreck_classic: { pasta: 'carcacas', len: 4.4 },
  wreck_sedan1: { pasta: 'carcacas', len: 4.6 }, /* (wreck_sedan2 ficou de fora: o arquivo vem com as proporções erradas) */
};
const CARCACAS = ['wreck_black', 'wreck_classic', 'wreck_sedan1', 'wreck_classic'];
const pronto = {};
let rng = 7654321; const rnd = () => ((rng = (rng * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); // sempre igual (online)

function preparar(nome) {
  const M = MODELOS[nome], sc = ASSETS.gltf['man_' + nome].scene; sc.updateMatrixWorld(true);
  const box = new THREE.Box3(); sc.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(b.min.x)) box.union(b); } });
  const c = box.getCenter(new THREE.Vector3()), s0 = box.getSize(new THREE.Vector3());
  // carro: o comprimento vai para o eixo z e a escala dá o tamanho de um carro de verdade
  const girar = M.len && s0.x > s0.z, esc = M.len ? M.len / Math.max(s0.x, s0.z) : M.escala;
  const norm = new THREE.Matrix4().makeRotationY(girar ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeScale(esc, esc, esc)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const size = girar ? new THREE.Vector3(s0.z, s0.y, s0.x).multiplyScalar(esc) : s0.clone().multiplyScalar(esc);
  const grupos = new Map();
  sc.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    const mat = o.material;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (mat.transparent && mat.opacity > 0.9 && !mat.alphaMap) mat.transparent = false; // muita coisa vem "transparente" à toa
    // peça de cor lisa (sem textura, opaca): vai toda para um material só, com a cor guardada em cada vértice
    const lisa = !mat.map && !mat.transparent && !mat.alphaMap && mat.color && !(mat.transmission > 0);
    if (lisa) { const n = g.attributes.position.count, cor = new Float32Array(n * 3), cl = mat.color; for (let i = 0; i < n; i++) cor.set([cl.r, cl.g, cl.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(cor, 3)); }
    const chave = lisa ? (mat.metalness > 0.5 ? 'lisa_metal' : 'lisa') : mat;
    if (!grupos.has(chave)) grupos.set(chave, []); grupos.get(chave).push(g);
  });
  const pecas = [];
  for (const k of ['lisa', 'lisa_metal']) if (grupos.has(k)) { const geos = grupos.get(k); grupos.delete(k); grupos.set(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k === 'lisa' ? 0.75 : 0.35, metalness: k === 'lisa' ? 0 : 0.8, name: 'mansao_' + k }), geos); }
  for (const [mat, geos] of grupos) { let geo = null; try { geo = geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch {} if (geo) pecas.push({ geo, mat }); }
  return { size, pecas };
}

// lugares
function planejar(info) {
  const L = [];
  const alturas = (x, z, w, d, rot) => { const cs = Math.cos(rot), sn = Math.sin(rot); let m = Infinity, M = -Infinity;
    for (const [a, b] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, d / 2], [0, -d / 2], [w / 2, 0], [-w / 2, 0]]) { const h = terrainH(x + a * cs + b * sn, z - a * sn + b * cs); m = Math.min(m, h); M = Math.max(M, h); } return [m, M]; };
  // mansões: nos trechos mais planos do morro leste (30-50 m de altura, vista para a cidade e o mar), olhando para oeste
  const mans = ['mansao1', 'mansao4', 'mansao5', 'mansao2', 'mansao6', 'mansao3', 'mansao5', 'mansao1', 'mansao4', 'mansao6'].filter(n => info[n]);
  const cands = [];
  for (let x = HALF + 150; x <= HALF + 330; x += 10) for (let z = -450; z <= 640; z += 10) {
    const [m, M] = alturas(x, z, 36, 36, 0); if (m > 4 && M - m < 4.5) cands.push([M - m - (z > 0 ? 0.6 : 0), x, z]); // prefere o lado do mar
  }
  cands.sort((a, b) => a[0] - b[0]);
  for (const n of mans) {
    const s = info[n].size, rot = -Math.PI / 2, w = s.z, d = s.x;
    const c = cands.find(([, x, z]) => L.every(l => Math.hypot(l.x - x, l.z - z) > 58)); if (!c) break;
    const [, x, z] = c, [m, M] = alturas(x, z, s.x, s.z, rot);
    L.push({ nome: n, x, z, y: M - 0.6, base: m - 1, rot, w, d, h: s.y });
  }
  // ferro-velho no pé do morro oeste (ao sul da favela) e carcaças largadas na beira da cidade
  const car = () => CARCACAS[(rnd() * CARCACAS.length) | 0];
  // [coerencia] ferro-velho organizado: lote cercado, carcaças em fileiras com corredor no meio, portão virado para a cidade
  for (const cx of [-HALF - 19, -HALF - 25, -HALF - 34, -HALF - 40]) for (let j = 0; j < 4; j++) {
    const n = car(); if (!info[n]) continue; const s = info[n].size;
    const x = cx + (rnd() - 0.5) * 0.6, z = -49 + j * 3.1 + (rnd() - 0.5) * 0.3, rot = Math.PI / 2 + (rnd() - 0.5) * 0.2 + (rnd() < 0.5 ? Math.PI : 0);
    L.push({ nome: n, x, z, y: terrainH(x, z) - 0.05, rot, w: s.x, d: s.z, h: s.y, carro: true });
  }
  for (let i = 0; i < 10; i++) {
    const n = car(); if (!info[n]) continue; const s = info[n].size, lado = i % 4, t = (rnd() - 0.5) * HALF * 1.6, off = HALF + 5 + rnd() * 5;
    const [x, z] = lado === 0 ? [off, t] : lado === 1 ? [-off, t - 200] : lado === 2 ? [t, -off] : [off + 3, t + 120];
    if ((lado === 1 && z > -70 && z < 310) || (lado === 2 && Math.abs(x - 216) < 25)) continue; /* [coerencia] nem na frente da favela/ferro-velho nem na entrada da estrada da serra */
    L.push({ nome: n, x, z, y: terrainH(x, z) - 0.05, rot: rnd() * Math.PI * 2, w: s.x, d: s.z, h: s.y, carro: true });
  }
  return L;
}

// carro largado no morro fica deitado no declive do chão (casa fica reta)
const _n = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _qy = new THREE.Quaternion();
function inclinar(l, q) {
  _qy.setFromAxisAngle(_up, l.rot);
  if (!l.carro) return q.copy(_qy);
  const e = 1.2; _n.set(terrainH(l.x - e, l.z) - terrainH(l.x + e, l.z), 2 * e, terrainH(l.x, l.z - e) - terrainH(l.x, l.z + e)).normalize();
  return q.setFromUnitVectors(_up, _n).multiply(_qy);
}
function montar() {
  const info = {}; for (const n of Object.keys(MODELOS)) if (pronto[n]) { try { info[n] = preparar(n); } catch (e) { console.warn('[mansoes]', n, e); } }
  const lugares = planejar(info), root = new THREE.Group(); root.name = 'mansoes';
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
  for (const [nome, I] of Object.entries(info)) {
    const meus = lugares.filter(l => l.nome === nome); if (!meus.length) continue;
    for (const pc of I.pecas) {
      const im = new THREE.InstancedMesh(pc.geo, pc.mat, meus.length);
      meus.forEach((l, i) => { inclinar(l, _q); im.setMatrixAt(i, _m.compose(_v.set(l.x, l.y, l.z), _q, _s)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      im.userData.todas = im.instanceMatrix.array.slice(); im.userData.pos = meus.map(l => [l.x, l.y, l.z]); // [desempenho] corte por distância de cada mansão
      im.userData.vis = -1;
      const raio = pc.geo.boundingSphere?.radius ?? (pc.geo.computeBoundingSphere(), pc.geo.boundingSphere.radius);
      im.castShadow = raio > (meus[0].carro ? 0.8 : 1.5); im.receiveShadow = true; // peça miúda não faz sombra
      root.add(im);
    }
  }
  // alicerce de pedra embaixo das mansões (no morro, o lado de baixo ficaria flutuando)
  const casas = lugares.filter(l => !l.carro && l.y - l.base > 0.4);
  if (casas.length) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8c8478, roughness: 0.95 });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, casas.length);
    casas.forEach((l, i) => { const h = l.y - l.base + 0.3; _q.setFromAxisAngle(_v.set(0, 1, 0), l.rot); im.setMatrixAt(i, _m.compose(_v.set(l.x, l.base + h / 2 - 0.05, l.z), _q, _s.set(l.d * 1.02, h, l.w * 1.02))); });
    _s.set(1, 1, 1); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; root.add(im);
  }
  for (const l of lugares) {
    const gira = Math.abs(Math.sin(l.rot)) > 0.5 && !l.carro, w = (gira ? l.w : l.d), d = (gira ? l.d : l.w), k = l.carro ? 0.4 : 0.45;
    const r = l.carro ? Math.max(l.w, l.d) * 0.5 : 0; // carro girado em qualquer ângulo: caixa quadrada menor
    addCollider(l.carro ? { x0: l.x - r * 0.6, z0: l.z - r * 0.6, x1: l.x + r * 0.6, z1: l.z + r * 0.6, h: l.y + l.h } : { x0: l.x - w * k, z0: l.z - d * k, x1: l.x + w * k, z1: l.z + d * k, h: l.y + l.h });
  }
  // tira as árvores da mata que ficaram dentro das mansões ou das carcaças
  const cidade = new Set((G.world?.trees || []).flatMap(t => (t.ims || []).map(([im]) => im))), _p = new THREE.Vector3();
  const dentro = (x, z) => lugares.some(l => { const r = l.carro ? 3 : Math.max(l.w, l.d) * 0.5 + 4; return Math.abs(x - l.x) < r && Math.abs(z - l.z) < r; });
  for (const im of G.scene.children) {
    if (!im.isInstancedMesh || cidade.has(im) || im.count > 5000) continue;
    let mudou = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); if (dentro(_p.x, _p.z)) { im.setMatrixAt(i, _m.makeScale(0, 0, 0)); mudou = true; } }
    if (mudou) im.instanceMatrix.needsUpdate = true;
  }
  { /* [coerencia] cerca de chapa em volta do ferro-velho, com portão virado para a cidade */
    const X0 = -HALF - 44, X1 = -HALF - 14, Z0 = -54, Z1 = -35, P = 2, pecas = [];
    const lado = (xa, za, xb, zb, porta) => { const n = Math.round(Math.hypot(xb - xa, zb - za) / P); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = xa + (xb - xa) * t, z = za + (zb - za) * t; if (porta && porta(x, z)) continue; pecas.push({ x, z, rot: Math.atan2(xb - xa, zb - za) }); } };
    lado(X0, Z0, X1, Z0); lado(X0, Z1, X1, Z1); lado(X0, Z0, X0, Z1); lado(X1, Z0, X1, Z1, (x, z) => z > -48 && z < -41);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 2.2, P), new THREE.MeshStandardMaterial({ color: 0x7a7468, roughness: 0.7, metalness: 0.4 }), pecas.length);
    const _q2 = new THREE.Quaternion(), _p2 = new THREE.Vector3(), _s2 = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);
    pecas.forEach((p, i) => { _q2.setFromAxisAngle(_y, p.rot); im.setMatrixAt(i, _m.compose(_p2.set(p.x, terrainH(p.x, p.z) + 1.0, p.z), _q2, _s2)); });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; root.add(im);
    const hy = terrainH(-HALF - 30, -45) + 2.2;
    addCollider({ x0: X0 - 0.2, x1: X1 + 0.2, z0: Z0 - 0.2, z1: Z0 + 0.2, h: hy }); addCollider({ x0: X0 - 0.2, x1: X1 + 0.2, z0: Z1 - 0.2, z1: Z1 + 0.2, h: hy });
    addCollider({ x0: X0 - 0.2, x1: X0 + 0.2, z0: Z0, z1: Z1, h: hy }); addCollider({ x0: X1 - 0.2, x1: X1 + 0.2, z0: Z0, z1: -48, h: hy }); addCollider({ x0: X1 - 0.2, x1: X1 + 0.2, z0: -41, z1: Z1, h: hy });
  }
  G.precompilar?.(root); // [desempenho] shaders das mansões preparados em paralelo antes do 1º desenho
  G.scene.add(root); G.mansoes = root; G.mansoesLugares = lugares; G.recoletarEstaticos?.(); G.recoletarLonge?.(); G.recoletarPropsSombra?.();
  console.log('[mansoes]', lugares.filter(l => !l.carro).length, 'mansões,', lugares.filter(l => l.carro).length, 'carcaças,', root.children.length, 'desenhos');
}

const FILA = Object.keys(MODELOS); let tIni = 20, carregando = false, feito = false;
function proximo() {
  if (G.leve) return; // [celular] mansões e carcaças (~3,9 MB) não carregam no celular (memória)
  const n = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!n) return;
  pronto['_' + n] = true; carregando = true;
  loadGLTF('man_' + n, '/jogo/assets/unity/' + MODELOS[n].pasta + '/' + n + '.glb').then(g => { if (g) pronto[n] = true; carregando = false; setTimeout(proximo, 300); });
}
// detalhe por distância: peça miúda (vaso, luminária, janela) só aparece perto; mansão muito longe some
let tVis = 0;
onFrame(dt => {
  const R = G.mansoes; if (!R || !G.camera || (tVis -= dt) > 0) return; tVis = 0.5;
  const c = G.camera.position;
  for (const im of R.children) {
    const bs = im.boundingSphere; if (!bs) continue;
    const r = im.geometry.boundingSphere?.radius || 1, lim = r < 2 ? 70 : r < 6 ? 220 : 900;
    const U = im.userData;
    if (!U.todas) { const d = c.distanceTo(bs.center) - bs.radius; im.visible = d < lim; continue; }
    // [desempenho] antes a distância era medida até a esfera que envolve TODAS as cópias (espalhadas por 1 km de morro e pela
    // beira da cidade): na prática nada sumia (~150 mil triângulos a mais vistos do Centro). Agora só ficam as cópias perto.
    const A = U.todas, dst = im.instanceMatrix.array, perto = [];
    for (let i = 0; i < U.pos.length; i++) { const p = U.pos[i]; if (Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) - r < lim) perto.push(i); }
    const chave = perto.join(',');
    if (chave !== U.vis) {
      U.vis = chave; perto.forEach((i, n) => dst.set(A.subarray(i * 16, i * 16 + 16), n * 16));
      im.count = perto.length; im.visible = perto.length > 0; if (perto.length) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    }
  }
});
onFrame(dt => {
  if (!G.started || feito) return;
  if (!pronto._ini) { if ((tIni -= dt) > 0) return; pronto._ini = true; proximo(); return; }
  if (!carregando && FILA.every(n => pronto[n] || pronto['_' + n])) { feito = true; try { montar(); } catch (e) { console.warn('[mansoes]', e); } }
});
