// Battle Boys — FAVELA DO MORRO e casas brasileiras (do projeto da Unity; Sketchfab CC BY 4.0 — créditos em assets/unity/LICENCAS.txt).
// A favela sobe o morro a OESTE da cidade (o terreno vai de 0 a ~45 m em 140 m); no pé do morro, fileiras de casas antigas.
// Desempenho: cada peça de cada modelo vira UM InstancedMesh com todas as casas daquele tipo (a favela inteira ≈ 30 desenhos).
import { G, THREE, ASSETS, loadGLTF, mergeGeometries } from '../engine.js';
import { terrainH, addCollider, HALF } from '../world.js';
import { onFrame } from './fx.js';

const MODELOS = {
  favela_br1:    { escala: 1, peso: 34 },
  favela_br2:    { escala: 1, peso: 30 },
  casa_comum:    { escala: 1, peso: 14 },
  casa_br:       { escala: 1, peso: 10 },
  slums:         { escala: 1.5, peso: 8 },
  colonial:      { escala: 1, peso: 0 },  // só no pé do morro
  casas_velhas1: { escala: 1, peso: 0 },
  casas_velhas2: { escala: 1, peso: 0 },
};
const pronto = {};
let rng = 1234567; const rnd = () => ((rng = (rng * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); // sempre a mesma favela (igual para todos no online)

// prepara um modelo: centraliza, apoia no chão, mede a planta; guarda cada malha com a matriz relativa
function preparar(nome) {
  const sc = ASSETS.gltf['fav_' + nome].scene, esc = MODELOS[nome].escala;
  sc.updateMatrixWorld(true);
  const box = new THREE.Box3(); sc.traverse(o => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (isFinite(b.min.x)) box.union(b); } });
  const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).multiplyScalar(esc);
  const norm = new THREE.Matrix4().makeScale(esc, esc, esc).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  // junta as partes do modelo por material (os modelos vêm picados em dezenas de peças: 250 desenhos → poucas dezenas)
  const grupos = new Map();
  sc.traverse(o => {
    if (!o.isMesh || !o.geometry?.attributes.position?.count || Array.isArray(o.material)) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(norm.clone().multiply(o.matrixWorld));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!grupos.has(o.material)) grupos.set(o.material, []); grupos.get(o.material).push(g);
  });
  const pecas = [], I = new THREE.Matrix4();
  for (const [mat, geos] of grupos) { let geo = null; try { geo = geos.length > 1 ? mergeGeometries(geos) : geos[0]; } catch {} if (geo) pecas.push({ geo, mat, m: I }); }
  return { size, pecas };
}

// lugares: favela no morro (oeste), casas antigas no pé do morro
function planejar(info) {
  const lugares = [], usados = [];
  const livre = (x, z, r) => usados.every(u => Math.hypot(u.x - x, u.z - z) > r + u.r);
  const base = (x, z, w, d) => { let m = Infinity, M = -Infinity; for (const [dx, dz] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) { const h = terrainH(x + dx, z + dz); m = Math.min(m, h); M = Math.max(M, h); } return [m, M]; };
  const sorteio = Object.entries(MODELOS).filter(([n, M]) => M.peso > 0 && info[n]), total = sorteio.reduce((a, [, M]) => a + M.peso, 0);
  const escolher = () => { let r = rnd() * total; for (const [n, M] of sorteio) if ((r -= M.peso) <= 0) return n; return sorteio[0][0]; };
  // pé do morro: duas fileiras de casas antigas e a colonial, de frente para a cidade
  for (const [n, z] of [['casas_velhas1', 70], ['casas_velhas2', 125], ['colonial', 165], ['casas_velhas1', 205], ['casas_velhas2', 255]]) {
    if (!info[n]) continue; const s = info[n].size, rot = Math.PI / 2, w = s.z, d = s.x; // girada 90°: a fileira corre ao longo de z
    const x = -HALF - 22 - w / 2; const [m] = base(x, z, w, d);
    lugares.push({ nome: n, x, z, y: m - 0.25, rot, w, d, h: s.y }); usados.push({ x, z, r: Math.max(w, d) / 2 });
  }
  // favela: subindo o morro em degraus, casas coladas, giradas de 90 em 90 graus
  for (let gx = -HALF - 55; gx > -HALF - 175; gx -= 13) for (let gz = 45; gz < 290; gz += 12) {
    const n = escolher(), s = info[n].size, rot = Math.floor(rnd() * 4) * Math.PI / 2, gira = Math.abs(Math.sin(rot)) > 0.5;
    const w = gira ? s.z : s.x, d = gira ? s.x : s.z, x = gx + (rnd() - 0.5) * 3, z = gz + (rnd() - 0.5) * 3;
    if (!livre(x, z, Math.min(w, d) * 0.42)) continue;
    const [m, M] = base(x, z, w, d); if (M - m > 9 || m < 1.5) continue; // inclinado demais ou ainda no plano
    lugares.push({ nome: n, x, z, y: m - 0.3, rot, w, d, h: s.y }); usados.push({ x, z, r: Math.min(w, d) * 0.45 });
  }
  return lugares;
}

function montar() {
  const info = {}; for (const n of Object.keys(MODELOS)) if (pronto[n]) info[n] = preparar(n);
  const lugares = planejar(info), root = new THREE.Group(); root.name = 'favela';
  const _m = new THREE.Matrix4(), _p = new THREE.Matrix4();
  for (const [nome, I] of Object.entries(info)) {
    const meus = lugares.filter(l => l.nome === nome); if (!meus.length) continue;
    for (const pc of I.pecas) {
      const im = new THREE.InstancedMesh(pc.geo, pc.mat, meus.length);
      meus.forEach((l, i) => { _p.makeRotationY(l.rot).setPosition(l.x, l.y, l.z); im.setMatrixAt(i, _m.multiplyMatrices(_p, pc.m)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true;
      root.add(im);
    }
  }
  for (const l of lugares) addCollider({ x0: l.x - l.w / 2 * 0.9, z0: l.z - l.d / 2 * 0.9, x1: l.x + l.w / 2 * 0.9, z1: l.z + l.d / 2 * 0.9, h: l.y + l.h });
  G.scene.add(root); G.favela = root; G.recoletarEstaticos?.();
  console.log('[favela]', lugares.length, 'construções,', root.children.length, 'desenhos');
}

// carrega em segundo plano depois que o jogo começou (um modelo por vez)
const FILA = Object.keys(MODELOS); let tIni = 8, carregando = false, feito = false;
function proximo() {
  const n = FILA.find(k => !pronto[k] && !pronto['_' + k]); if (!n) return;
  pronto['_' + n] = true; carregando = true;
  loadGLTF('fav_' + n, '/jogo/assets/unity/favela/' + n + '.glb').then(g => { if (g) pronto[n] = true; carregando = false; setTimeout(proximo, 300); });
}
onFrame(dt => {
  if (!G.started || feito) return;
  if (!pronto._ini) { if ((tIni -= dt) > 0) return; pronto._ini = true; proximo(); return; }
  if (!carregando && FILA.every(n => pronto[n] || pronto['_' + n])) { feito = true; try { montar(); } catch (e) { console.warn('[favela]', e); } }
});
